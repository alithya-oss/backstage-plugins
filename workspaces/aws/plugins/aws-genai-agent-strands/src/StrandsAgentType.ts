/*
 * Copyright 2026 The Alithya Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  Agent,
  Message,
  SessionManager,
  StructuredOutputError,
  TextBlock,
  type AgentResult,
  type InvokeArgs,
  type Model,
  type Tool,
} from '@strands-agents/sdk';
import { z } from 'zod';
import { BackstageCredentials } from '@backstage/backend-plugin-api';
import { CompoundEntityRef } from '@backstage/catalog-model';
import {
  ActionsService,
  ActionsServiceAction,
} from '@backstage/backend-plugin-api/alpha';
import type { ToolInterface } from '@langchain/core/tools';
import type { SnapshotStorage } from '@strands-agents/sdk';
import {
  AgentApprovalDecision,
  AgentConfig,
  AgentPendingApproval,
  AgentType,
  PeerAgentToolInstance,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import {
  AgentModelStatus,
  ChatEvent,
  GenerateResponse,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { LoggerService } from '@backstage/backend-plugin-api';
import { readStrandsAgentConfig, StrandsAgentConfig } from './config';
import {
  addApprovalHook,
  requiresApproval,
  toInterruptResponses,
} from './approval';
import { describeProviderError } from './errors';
import { StrandsEventMapper } from './events';
import { createModel } from './models';
import { RemoteStrandsAgentType } from './remote';
import { setupStrandsTracing } from './tracing';
import {
  assertStateCapabilities,
  createSessionManager,
  createSessionManagerStorage,
  getCheckpointId,
  hasCheckpoint,
  readPendingApprovals,
} from './state';
import {
  createActionTools,
  createPeerAgentTools,
  createToolkitTools,
} from './tools';

const MODEL_CHECK_TIMEOUT_MS = 5000;
const FOLLOW_UP_MAX_TOKENS = 200;
const FOLLOW_UP_MAX_REPLY_CHARS = 4000;

/** @internal */
export interface StrandsAgentTypeOptions {
  /** Name of the agent, also the stable SDK agent id. */
  name: string;
  prompt?: string;
  config: StrandsAgentConfig;
  model: Model;
  logger: LoggerService;
  actions: ActionsService;
  /** Toolkit tools the agent was configured with. */
  tools: ToolInterface[];
  /** Where the conversation state of every session is kept. */
  snapshotStorage: SnapshotStorage;
  /** Builds the model of the follow-up call: a light copy of the agent's model. */
  followUpModel?: (modelId?: string) => Model;
}

function textOf(result: AgentResult): string {
  return result.lastMessage.content
    .map(block => (block.type === 'textBlock' ? block.text : ''))
    .join('');
}

/** Reads the follow-ups out of the model's answer: a JSON array of strings. */
function parseFollowUps(text: string, count: number): string[] {
  const array = text.match(/\[[\s\S]*\]/)?.[0];
  if (!array) {
    return [];
  }
  try {
    const parsed = JSON.parse(array);
    return Array.isArray(parsed)
      ? parsed
          .filter((item): item is string => typeof item === 'string')
          .map(item => item.trim())
          .filter(item => item.length > 0)
          .slice(0, count)
      : [];
  } catch {
    return [];
  }
}

/**
 * The `strands` agent type running the agent inside the Backstage backend.
 *
 * A new SDK agent is built for every call. State is not kept in the object.
 *
 * @internal
 */
export class StrandsAgentType implements AgentType {
  private readonly secrets: string[];
  private readonly followUpModel: (modelId?: string) => Model;

  constructor(private readonly options: StrandsAgentTypeOptions) {
    const model = options.config.model;
    this.secrets = model?.provider === 'open-responses' ? [model.apiKey] : [];
    this.followUpModel =
      options.followUpModel ??
      (modelId => {
        if (!model) {
          throw new Error('The agent has no model to follow up with');
        }
        return createModel({
          ...model,
          modelId: modelId ?? model.modelId,
          maxTokens: FOLLOW_UP_MAX_TOKENS,
        });
      });
  }

  static async fromConfig(
    agentConfig: AgentConfig,
    deps: {
      logger: LoggerService;
      actions: ActionsService;
      tools: ToolInterface[];
      /** The database storage, used by the default state backend. */
      snapshotStorage: SnapshotStorage;
    },
  ): Promise<AgentType> {
    const { logger } = deps;
    const config = readStrandsAgentConfig(agentConfig.name, agentConfig.config);
    await setupStrandsTracing(config.tracing.enabled, logger);
    if (config.runtime.type === 'agentcore') {
      return RemoteStrandsAgentType.fromConfig(agentConfig, config, logger);
    }
    assertStateCapabilities(agentConfig.name, config.state);
    // Each agent keeps its state in the backend it selects.
    const snapshotStorage =
      config.state.type === 'database'
        ? deps.snapshotStorage
        : createSessionManagerStorage(config.state.storage);
    if (!config.model) {
      throw new Error(`Agent '${agentConfig.name}': a model is required`);
    }
    let model: Model;
    try {
      model = createModel(config.model);
    } catch (error) {
      throw new Error(`Agent '${agentConfig.name}': ${error.message}`);
    }
    logger.info(
      `Instantiating strands agent ${agentConfig.name} using model '${config.model.modelId}'`,
    );
    return new StrandsAgentType({
      name: agentConfig.name,
      prompt: agentConfig.prompt || undefined,
      config,
      model,
      logger,
      actions: deps.actions,
      tools: deps.tools,
      snapshotStorage,
    });
  }

  private createAgent(
    sessionId: string,
    userEntityRef: CompoundEntityRef | undefined,
    tools: Tool[],
    options: {
      runContext?: string;
      agentActions: ActionsServiceAction[];
      /** Whether a user can answer an approval request in this run. */
      interactive: boolean;
    },
  ): { agent: Agent; sessionManager: SessionManager } {
    const { runContext, agentActions, interactive } = options;
    const prompt = this.options.prompt?.replace(
      '{username}',
      userEntityRef?.name ?? 'unknown',
    );
    // The run context is shown to the model for this run only: it is part of
    // the system prompt of this agent, which is never stored.
    const systemPrompt =
      [prompt, runContext].filter(Boolean).join('\n\n') || undefined;
    const sessionManager = createSessionManager(
      this.options.snapshotStorage,
      sessionId,
    );
    const agent = new Agent({
      id: this.options.name,
      name: this.options.name,
      model: this.options.model,
      systemPrompt,
      tools,
      sessionManager,
      printer: false,
    });
    const { approval } = this.options.config;
    addApprovalHook(agent, {
      gated: new Map(
        agentActions
          .filter(action => requiresApproval(action, approval))
          .map(action => [action.name, action]),
      ),
      interactive,
      timeoutMinutes: approval.timeoutMinutes,
    });
    return { agent, sessionManager };
  }

  /** Tools of one call. They close over the caller's credentials. */
  private buildTools(
    agentActions: ActionsServiceAction[],
    peerAgentTools: PeerAgentToolInstance[],
    credentials: BackstageCredentials,
  ): Tool[] {
    return [
      ...createActionTools({
        actions: this.options.actions,
        agentActions,
        credentials,
      }),
      ...createPeerAgentTools(peerAgentTools),
      ...createToolkitTools({
        tools: this.options.tools,
        credentials,
        logger: this.options.logger,
      }),
    ];
  }

  public async stream(
    userMessage: string,
    sessionId: string,
    _newSession: boolean,
    agentActions: ActionsServiceAction[],
    peerAgentTools: PeerAgentToolInstance[],
    _logger: LoggerService,
    options: {
      userEntityRef?: CompoundEntityRef;
      credentials: BackstageCredentials;
      signal?: AbortSignal;
      runContext?: string;
      resume?: AgentApprovalDecision[];
      approval?: { interactive: boolean };
      checkpointId?: string;
    },
  ): Promise<ReadableStream<ChatEvent>> {
    const { signal, checkpointId, resume } = options;
    const name = this.options.name;
    // An unknown checkpoint is refused before any model call.
    if (
      checkpointId !== undefined &&
      !(await this.hasCheckpoint(sessionId, checkpointId))
    ) {
      throw new Error(
        `Checkpoint ${checkpointId} does not exist in session ${sessionId}`,
      );
    }
    const { agent, sessionManager } = this.createAgent(
      sessionId,
      options.userEntityRef,
      this.buildTools(agentActions, peerAgentTools, options.credentials),
      {
        runContext: options.runContext,
        agentActions,
        interactive: options.approval?.interactive === true,
      },
    );
    // Restores the latest snapshot of the session.
    await agent.initialize();
    let input: InvokeArgs = userMessage;
    if (checkpointId !== undefined) {
      // The run starts from the checkpoint and saves its result as the new
      // latest snapshot. The snapshots of the original branch are not touched.
      await sessionManager.restoreSnapshot({
        target: agent,
        snapshotId: checkpointId,
      });
    } else if (resume) {
      const responses = toInterruptResponses(
        resume,
        await readPendingApprovals(
          this.options.snapshotStorage,
          sessionId,
          name,
        ),
      );
      if (responses.length === 0) {
        throw new Error(
          `Session ${sessionId} has no pending approval to answer`,
        );
      }
      input = responses;
    } else if (
      agent.messages.length === 0 &&
      (await sessionManager.listSnapshotIds({ target: agent, limit: 1 }))
        .length === 0
    ) {
      // The empty conversation is the first checkpoint, so that the first
      // message can be edited and answered again.
      await sessionManager.saveSnapshot({ target: agent, isLatest: false });
    }
    const mapper = new StrandsEventMapper(sessionId);
    const secrets = this.secrets;
    const events = agent.stream(input);
    const abort = () => agent.cancel();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) {
      abort();
    }

    return new ReadableStream<ChatEvent>({
      start(controller) {
        controller.enqueue(mapper.start());
      },
      async pull(controller) {
        try {
          while (true as const) {
            const { done, value } = await events.next();
            // After an abort the run is drained without reporting anything.
            if (done || signal?.aborted) {
              if (!done) {
                while (!(await events.next()).done) {
                  // Drained so the agent releases its resources.
                }
              }
              controller.close();
              return;
            }
            const mapped = mapper.map(value);
            for (const event of mapped) {
              controller.enqueue(event);
            }
            if (mapped.length > 0) {
              return;
            }
          }
        } catch (error) {
          if (!signal?.aborted) {
            controller.enqueue({
              type: 'ErrorEvent',
              message: describeProviderError(error, secrets),
            });
          }
          controller.close();
        }
      },
      async cancel() {
        agent.cancel();
        await events.return(undefined as never).catch(() => undefined);
      },
    }).pipeThrough(
      new TransformStream<ChatEvent, ChatEvent>({
        flush: () => signal?.removeEventListener('abort', abort),
      }),
    );
  }

  public async generate(
    prompt: string,
    sessionId: string,
    agentActions: ActionsServiceAction[],
    peerAgentTools: PeerAgentToolInstance[],
    logger: LoggerService,
    options: {
      userEntityRef?: CompoundEntityRef;
      credentials: BackstageCredentials;
      responseFormat?: Record<string, any>;
      signal?: AbortSignal;
    },
  ): Promise<GenerateResponse> {
    const { responseFormat, signal } = options;
    const { agent } = this.createAgent(
      sessionId,
      options.userEntityRef,
      this.buildTools(agentActions, peerAgentTools, options.credentials),
      { agentActions, interactive: false },
    );
    let result: AgentResult;
    try {
      result = await agent.invoke(prompt, {
        cancelSignal: signal,
        ...(responseFormat && {
          structuredOutputSchema: z.fromJSONSchema(responseFormat as any),
        }),
      });
    } catch (error) {
      if (error instanceof StructuredOutputError) {
        throw new Error(
          'The model output did not match the requested response format',
        );
      }
      throw new Error(describeProviderError(error, this.secrets));
    }
    if (result.stopReason === 'cancelled') {
      throw new Error(`Generation for session ${sessionId} was cancelled`);
    }
    if (responseFormat) {
      if (result.structuredOutput === undefined) {
        throw new Error(
          'The model output did not match the requested response format',
        );
      }
      return { output: result.structuredOutput };
    }
    const output = textOf(result);
    if (!output) {
      const message = `No output messages found for session ${sessionId}`;
      logger.error(message);
      throw new Error(message);
    }
    return { output };
  }

  public async getPendingApprovals(
    sessionId: string,
    _agentActions: ActionsServiceAction[],
    _peerAgentTools: PeerAgentToolInstance[],
    _options: { credentials: BackstageCredentials },
  ): Promise<AgentPendingApproval[]> {
    return readPendingApprovals(
      this.options.snapshotStorage,
      sessionId,
      this.options.name,
    );
  }

  public getCheckpointId(
    sessionId: string,
    position: 'latest' | 'first',
  ): Promise<string | undefined> {
    return getCheckpointId(
      this.options.snapshotStorage,
      sessionId,
      this.options.name,
      position,
    );
  }

  public hasCheckpoint(
    sessionId: string,
    checkpointId: string,
  ): Promise<boolean> {
    return hasCheckpoint(
      this.options.snapshotStorage,
      sessionId,
      this.options.name,
      checkpointId,
    );
  }

  public async suggestFollowUps(
    input: { userMessage: string; reply: string },
    options: { model?: string; count: number; signal: AbortSignal },
  ): Promise<string[]> {
    const agent = new Agent({
      model: this.followUpModel(options.model),
      printer: false,
      systemPrompt:
        `Propose up to ${options.count} short follow-up questions the user could ask next. ` +
        'Reply with a JSON array of strings and nothing else. ' +
        'Write them in the language of the user.',
    });
    const result = await agent.invoke(
      `User:\n${input.userMessage}\n\nAssistant:\n${input.reply.slice(
        0,
        FOLLOW_UP_MAX_REPLY_CHARS,
      )}`,
      { cancelSignal: options.signal },
    );
    if (result.stopReason === 'cancelled') {
      throw new Error('Follow-up suggestions were aborted');
    }
    return parseFollowUps(textOf(result), options.count);
  }

  public describeModel(): AgentModelStatus {
    const model = this.options.config.model;
    if (!model) {
      return { provider: 'unknown', status: 'unknown' };
    }
    return {
      provider: model.provider,
      modelId: model.modelId,
      ...(model.provider === 'bedrock' && { region: model.region }),
      status: 'configured',
    };
  }

  public async checkModel(signal: AbortSignal): Promise<AgentModelStatus> {
    const described = this.describeModel();
    const checkedAt = new Date().toISOString();
    const probe = new AbortController();
    const stop = () => probe.abort();
    const timer = setTimeout(stop, MODEL_CHECK_TIMEOUT_MS);
    signal.addEventListener('abort', stop, { once: true });
    try {
      signal.throwIfAborted();
      // One request, read until the model starts to answer, then dropped: this
      // bounds the tokens the check costs.
      const events = this.options.model.stream(
        [new Message({ role: 'user', content: [new TextBlock('ping')] })],
        { cancelSignal: probe.signal },
      );
      for await (const event of events) {
        if (event.type === 'modelContentBlockDeltaEvent') {
          break;
        }
      }
      return { ...described, status: 'connected', checkedAt };
    } catch (error) {
      return {
        ...described,
        status: 'unreachable',
        checkedAt,
        message: describeProviderError(error, this.secrets),
      };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      probe.abort();
    }
  }
}
