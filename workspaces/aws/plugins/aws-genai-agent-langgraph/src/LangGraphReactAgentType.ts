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

import { Config } from '@backstage/config';
import { JsonObject } from '@backstage/types';
import {
  BackstageCredentials,
  LoggerService,
} from '@backstage/backend-plugin-api';
import {
  CompoundEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { ChatBedrockConverse } from '@langchain/aws';
import { ChatOpenAI } from '@langchain/openai';
import { ChatOllama } from '@langchain/ollama';
import {
  BaseCheckpointSaver,
  Command,
  interrupt,
  MemorySaver,
} from '@langchain/langgraph';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { DynamicStructuredTool, ToolInterface } from '@langchain/core/tools';
import {
  ApprovalAnswer,
  ApprovalInterruptValue,
  createPromptModifier,
  deniedResult,
  InvokeAgentTool,
  isApprovalInterruptValue,
  PausedCall,
  requiresApproval,
  ResponseTransformStream,
} from './util';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import {
  LangGraphAgentConfig,
  DEFAULT_APPROVAL_TIMEOUT_MINUTES,
  DEFAULT_BUDGET_TOKENS,
  readLangGraphAgentConfig,
  readSharedLangGraphAgentConfig,
  SharedLangGraphAgentConfig,
} from './config';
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
import { CallbackHandler } from 'langfuse-langchain';
import { SqliteSaver } from '@langchain/langgraph-checkpoint-sqlite';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import {
  ActionsService,
  ActionsServiceAction,
} from '@backstage/backend-plugin-api/alpha';

const MODEL_CHECK_TIMEOUT_MS = 5000;
const FOLLOW_UP_MAX_TOKENS = 200;
const FOLLOW_UP_MAX_REPLY_CHARS = 4000;
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
/**
 * Reduces a URL to its origin and path, dropping user information, query and
 * fragment so no secret embedded in it leaves the backend.
 */
function sanitizeBaseUrl(raw: string): string | undefined {
  try {
    const url = new URL(raw);
    return `${url.protocol}//${url.host}${url.pathname}`.replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}
/** Reads the follow-ups out of the model's answer: a JSON array, or one per line. */
export function parseFollowUps(content: unknown, count: number): string[] {
  const text = Array.isArray(content)
    ? content
        .map(block => (typeof block === 'string' ? block : block?.text ?? ''))
        .join('')
    : String(content ?? '');
  let items: unknown[] | undefined;
  const array = text.match(/\[[\s\S]*\]/)?.[0];
  if (array) {
    try {
      const parsed = JSON.parse(array);
      items = Array.isArray(parsed) ? parsed : undefined;
    } catch {
      items = undefined;
    }
  }
  items ??= text
    .split('\n')
    .map(line => line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, ''));
  return items
    .filter((item): item is string => typeof item === 'string')
    .map(item => item.trim())
    .filter(item => item.length > 0)
    .slice(0, count);
}

export class LangGraphReactAgentType implements AgentType {
  private readonly prompt?: string;
  private readonly followUpModel: (model?: string) => BaseChatModel;

  public constructor(
    private readonly llm: BaseChatModel,
    private readonly actions: ActionsService,
    private readonly tools: ToolInterface[],
    private readonly checkpointSaver: BaseCheckpointSaver,
    private readonly langGraphAgentConfig: LangGraphAgentConfig,
    private readonly sharedConfig: SharedLangGraphAgentConfig,
    options: {
      prompt?: string;
      /** Builds the model of the follow-up call. Defaults to a light copy of the agent's model. */
      followUpModel?: (model?: string) => BaseChatModel;
    },
  ) {
    this.prompt = options.prompt;
    this.followUpModel =
      options.followUpModel ?? (model => this.createFollowUpModel(model));
  }

  static async fromConfig(
    rootConfig: Config,
    agentConfig: AgentConfig,
    actions: ActionsService,
    tools: ToolInterface[],
    logger: LoggerService,
    dbConfig: any,
  ) {
    const prompt = agentConfig.prompt;

    const sharedLangGraphConfig = readSharedLangGraphAgentConfig(rootConfig);

    const agentLangGraphConfig = readLangGraphAgentConfig(agentConfig.config);

    let agentModel: BaseChatModel;

    if (agentLangGraphConfig.bedrock) {
      agentModel =
        LangGraphReactAgentType.createBedrockModel(agentLangGraphConfig);
    } else if (agentLangGraphConfig.openai) {
      agentModel = LangGraphReactAgentType.createOpenAIModel(
        agentLangGraphConfig,
        logger,
      );
    } else if (agentLangGraphConfig.ollama) {
      agentModel = LangGraphReactAgentType.createOllamaModel(
        agentLangGraphConfig,
        logger,
      );
    } else {
      throw new Error('No agent model configured');
    }

    logger.info(
      `Instantiating langgraph-react gent ${
        agentConfig.name
      } using model '${agentModel.getName()}'`,
    );

    const agentCheckpointer = await this.createCheckpointer(
      sharedLangGraphConfig,
      dbConfig,
      logger,
    );

    return new LangGraphReactAgentType(
      agentModel,
      actions,
      tools,
      agentCheckpointer,
      agentLangGraphConfig,
      sharedLangGraphConfig,
      {
        prompt,
      },
    );
  }

  private static async createCheckpointer(
    sharedConfig: SharedLangGraphAgentConfig,
    dbConfig: any,
    logger: LoggerService,
  ) {
    if (sharedConfig.memory === 'backstage') {
      if (dbConfig.client === 'pg') {
        logger.info('Using postgres checkpointer');

        const host = dbConfig.connection.host;
        const port = dbConfig.connection.port;
        const user = dbConfig.connection.user;
        const password = dbConfig.connection.password;

        const database = dbConfig.connection.database;

        const checkpointer = PostgresSaver.fromConnString(
          `postgresql://${user}:${password}@${host}:${port}/${database}`,
        );

        await checkpointer.setup();

        return checkpointer;
      } else if (dbConfig.client === 'better-sqlite3') {
        logger.info('Using sqlite checkpointer');

        const checkpointer = SqliteSaver.fromConnString(':memory:');

        return checkpointer;
      }

      throw new Error(`Unsupported database client ${dbConfig.client}`);
    }

    logger.info('Using in-memory checkpointer');

    return new MemorySaver();
  }

  private static createBedrockModel(config: LangGraphAgentConfig) {
    const { modelId, region, profile } = config.bedrock!;
    const reasoning = config.reasoning?.enabled ? config.reasoning : undefined;

    return new ChatBedrockConverse({
      model: modelId,
      region: region,
      streaming: true,
      // Claude only thinks with temperature 1, validated at config read.
      temperature: reasoning ? 1 : config.temperature,
      maxTokens: config.maxTokens,
      topP: config.topP,
      profile,
      ...(reasoning && {
        additionalModelRequestFields: {
          thinking: {
            type: 'enabled',
            budget_tokens: reasoning.budgetTokens ?? DEFAULT_BUDGET_TOKENS,
          },
        },
      }),
    });
  }

  private static createOpenAIModel(
    config: LangGraphAgentConfig,
    logger: LoggerService,
  ) {
    const { modelName, apiKey } = config.openai!;

    const baseUrl = config.openai?.baseUrl ?? 'https://api.openai.com/v1';

    logger.info(
      `Instantiating ChatOpenAI model '${modelName}' using baseUrl '${baseUrl}'`,
    );

    const reasoning = config.reasoning?.enabled ? config.reasoning : undefined;
    return new ChatOpenAI({
      // Chat Completions does not return reasoning, the Responses API does.
      ...(reasoning && {
        useResponsesApi: true,
        reasoning: { summary: 'auto', effort: reasoning.effort },
      }),
      configuration: {
        baseURL: baseUrl,
      },
      apiKey: apiKey,
      streaming: true,
      model: modelName,
      temperature: config.temperature,
      maxTokens: config.maxTokens,
      topP: config.topP,
    });
  }

  private static createOllamaModel(
    config: LangGraphAgentConfig,
    logger: LoggerService,
  ) {
    const { model, baseUrl } = config.ollama!;

    logger.info(`Instantiating ChatOllama model using baseUrl '${baseUrl}'`);

    return new ChatOllama({
      ...(config.reasoning?.enabled && { think: true }),
      model: model,
      baseUrl: baseUrl,
      streaming: true,
      temperature: config.temperature,
      topP: config.topP,
    });
  }

  /**
   * A copy of the agent's model for the follow-up call: same provider, no
   * reasoning, a short answer, optionally another model of that provider.
   */
  private createFollowUpModel(model?: string): BaseChatModel {
    const {
      bedrock,
      openai,
      ollama,
      reasoning: _reasoning,
      ...rest
    } = this.langGraphAgentConfig;
    const config: LangGraphAgentConfig = {
      ...rest,
      maxTokens: FOLLOW_UP_MAX_TOKENS,
      ...(bedrock && {
        bedrock: { ...bedrock, modelId: model ?? bedrock.modelId },
      }),
      ...(openai && {
        openai: { ...openai, modelName: model ?? openai.modelName },
      }),
      ...(ollama && { ollama: { ...ollama, model: model ?? ollama.model } }),
    };
    const logger = { info: () => {} } as unknown as LoggerService;
    if (config.bedrock) {
      return LangGraphReactAgentType.createBedrockModel(config);
    }
    if (config.openai) {
      return LangGraphReactAgentType.createOpenAIModel(config, logger);
    }
    return LangGraphReactAgentType.createOllamaModel(config, logger);
  }

  public async suggestFollowUps(
    input: { userMessage: string; reply: string },
    options: { model?: string; count: number; signal: AbortSignal },
  ): Promise<string[]> {
    const answer = await this.followUpModel(options.model).invoke(
      [
        new SystemMessage(
          `Propose up to ${options.count} short follow-up questions the user could ask next. ` +
            'Reply with a JSON array of strings and nothing else. ' +
            'Write them in the language of the user.',
        ),
        new HumanMessage(
          `User:\n${input.userMessage}\n\nAssistant:\n${input.reply.slice(
            0,
            FOLLOW_UP_MAX_REPLY_CHARS,
          )}`,
        ),
      ],
      { signal: options.signal },
    );
    return parseFollowUps(answer.content, options.count);
  }

  public describeModel(): AgentModelStatus {
    const { bedrock, openai, ollama } = this.langGraphAgentConfig;
    if (bedrock) {
      return {
        provider: 'bedrock',
        modelId: bedrock.modelId,
        region: bedrock.region,
        status: 'configured',
      };
    }
    if (openai) {
      return {
        provider: 'openai',
        modelId: openai.modelName,
        baseUrl: sanitizeBaseUrl(openai.baseUrl ?? DEFAULT_OPENAI_BASE_URL),
        status: 'configured',
      };
    }
    if (ollama) {
      return {
        provider: 'ollama',
        modelId: ollama.model,
        baseUrl: sanitizeBaseUrl(ollama.baseUrl),
        status: 'configured',
      };
    }
    return { provider: 'unknown', status: 'unknown' };
  }
  public async checkModel(signal: AbortSignal): Promise<AgentModelStatus> {
    const described = this.describeModel();
    const { openai, ollama } = this.langGraphAgentConfig;
    // Bedrock has no free probe, so it is reported as configured only.
    let target: { url: string; headers: Record<string, string> } | undefined;
    if (openai) {
      const base = (openai.baseUrl ?? DEFAULT_OPENAI_BASE_URL).replace(
        /\/+$/,
        '',
      );
      target = {
        url: `${base}/models`,
        headers: { Authorization: `Bearer ${openai.apiKey}` },
      };
    } else if (ollama) {
      target = {
        url: `${ollama.baseUrl.replace(/\/+$/, '')}/api/tags`,
        headers: {},
      };
    }
    if (!target) {
      return described;
    }
    const checkedAt = new Date().toISOString();
    try {
      const response = await fetch(target.url, {
        headers: target.headers,
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(MODEL_CHECK_TIMEOUT_MS),
        ]),
      });
      if (response.ok) {
        return { ...described, status: 'connected', checkedAt };
      }
      return {
        ...described,
        status: 'unreachable',
        checkedAt,
        message: `The model service answered with status ${response.status}.`,
      };
    } catch {
      return {
        ...described,
        status: 'unreachable',
        checkedAt,
        message: 'The model service did not answer.',
      };
    }
  }
  private buildCallbackHandler(
    sessionId: string,
    userEntityRef?: CompoundEntityRef,
  ): CallbackHandler[] {
    const callbacks: CallbackHandler[] = [];

    const userId = userEntityRef
      ? stringifyEntityRef(userEntityRef)
      : 'unknown';

    if (this.sharedConfig.langfuse) {
      callbacks.push(
        new CallbackHandler({
          ...this.sharedConfig.langfuse,
          sessionId,
          userId,
        }),
      );
    }

    return callbacks;
  }

  public async stream(
    userMessage: string,
    sessionId: string,
    newSession: boolean,
    agentActions: ActionsServiceAction[],
    peerAgentTools: PeerAgentToolInstance[],
    _: LoggerService,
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
    const messages: (SystemMessage | HumanMessage)[] = [];

    const { userEntityRef, credentials } = options;

    if (this.prompt) {
      if (newSession) {
        messages.push(this.buildSystemPrompt(this.prompt, userEntityRef));
      }
    }

    messages.push(new HumanMessage(userMessage));

    const agent = this.createAgent(
      await this.buildActionsTools(
        agentActions,
        peerAgentTools,
        credentials,
        options.approval?.interactive === true,
      ),
      {
        checkpointer: this.checkpointSaver,
        prompt:
          this.langGraphAgentConfig.messagesMaxTokens || options.runContext
            ? createPromptModifier(
                this.langGraphAgentConfig.messagesMaxTokens,
                options.runContext,
              )
            : undefined,
      },
    );
    const threadConfig = { configurable: { thread_id: sessionId } };
    // A resumed run answers the interrupts the run before it paused on.
    const resumed = options.resume
      ? await this.readPaused(agent, threadConfig)
      : [];
    const input = options.resume
      ? new Command({
          resume: Object.fromEntries(
            options.resume.map(
              ({ approvalId, decision, reason }): [string, ApprovalAnswer] => [
                approvalId,
                { decision, ...(reason && { reason }) },
              ],
            ),
          ),
        })
      : { messages };
    const eventStreamFinalRes = agent.streamEvents(input, {
      version: 'v2',
      callbacks: this.buildCallbackHandler(sessionId, userEntityRef),
      recursionLimit: this.sharedConfig.recursionLimit,
      configurable: {
        thread_id: sessionId,
        // A run that starts from an earlier checkpoint forks the thread.
        ...(options.checkpointId && { checkpoint_id: options.checkpointId }),
        credentials,
      },
      signal: options.signal,
    });

    const stream = eventStreamFinalRes.pipeThrough(
      new ResponseTransformStream(sessionId, undefined, {
        resumed,
        getPaused: () => this.readPaused(agent, threadConfig),
      }),
    );

    return new ReadableStream({
      async start(controller) {
        const reader = stream.getReader();
        try {
          while (true as const) {
            const { done, value } = await reader.read();
            if (done) break;
            controller.enqueue(value);
          }
          controller.close();
        } catch (error: any) {
          if (error.message && error.message === 'Abort') {
            return;
          }

          controller.error(error);
        } finally {
          reader.releaseLock();
        }
      },
    });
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
    const messages: (SystemMessage | HumanMessage)[] = [];

    const { userEntityRef, credentials, responseFormat } = options;

    if (this.prompt) {
      messages.push(this.buildSystemPrompt(this.prompt, userEntityRef));
    }

    messages.push(new HumanMessage(prompt));

    let output: any = '';

    const agent = this.createAgent(
      await this.buildActionsTools(
        agentActions,
        peerAgentTools,
        credentials,
        false,
      ),
      { responseFormat },
    );
    const finalState = await agent.invoke(
      { messages },
      {
        callbacks: this.buildCallbackHandler(sessionId, userEntityRef),
        recursionLimit: this.sharedConfig.recursionLimit,
        configurable: {
          thread_id: sessionId,
          credentials,
        },
        signal: options.signal,
      },
    );

    if (responseFormat) {
      return {
        output: finalState.structuredResponse,
      };
    }

    const outputMessages = finalState.messages.slice(messages.length);

    if (outputMessages.length > 0) {
      const outputMessage = outputMessages[outputMessages.length - 1];

      output = outputMessage.content;
    } else {
      const errorMessage = `No output messages found for session ${sessionId}`;
      logger.error(errorMessage);
      throw new Error(errorMessage);
    }

    return {
      output,
    };
  }

  private createAgent(
    tools: Parameters<typeof createReactAgent>[0]['tools'],
    options: Omit<Parameters<typeof createReactAgent>[0], 'llm' | 'tools'>,
  ) {
    // Version 2 runs each tool call as its own task, so a call that finished
    // before another paused for approval is not run again on resume.
    return createReactAgent({
      llm: this.llm,
      tools,
      version: 'v2',
      ...options,
    });
  }
  public async getCheckpointId(
    sessionId: string,
    position: 'latest' | 'first',
  ): Promise<string | undefined> {
    const config = { configurable: { thread_id: sessionId } };
    if (position === 'latest') {
      return (await this.checkpointSaver.getTuple(config))?.config.configurable
        ?.checkpoint_id;
    }
    let first: string | undefined;
    for await (const tuple of this.checkpointSaver.list(config)) {
      if (!tuple.parentConfig) {
        first = tuple.config.configurable?.checkpoint_id;
      }
    }
    return first;
  }
  public async hasCheckpoint(
    sessionId: string,
    checkpointId: string,
  ): Promise<boolean> {
    const tuple = await this.checkpointSaver.getTuple({
      configurable: { thread_id: sessionId, checkpoint_id: checkpointId },
    });
    return tuple !== undefined;
  }
  public async getPendingApprovals(
    sessionId: string,
    agentActions: ActionsServiceAction[],
    peerAgentTools: PeerAgentToolInstance[],
    options: { credentials: BackstageCredentials },
  ): Promise<AgentPendingApproval[]> {
    const agent = this.createAgent(
      await this.buildActionsTools(
        agentActions,
        peerAgentTools,
        options.credentials,
        true,
      ),
      { checkpointer: this.checkpointSaver },
    );
    return (
      await this.readPaused(agent, { configurable: { thread_id: sessionId } })
    ).map(({ approvalId, toolCallId, name, input, expiresAt, action }) => ({
      approvalId,
      toolCallId,
      name,
      action,
      input,
      expiresAt,
    }));
  }
  /**
   * The approval interrupts the checkpoint of a conversation holds.
   */
  private async readPaused(
    agent: ReturnType<LangGraphReactAgentType['createAgent']>,
    config: { configurable: { thread_id: string } },
  ): Promise<(PausedCall & { action: string })[]> {
    const state = await agent.getState(config);
    const paused: (PausedCall & { action: string })[] = [];
    for (const task of state.tasks) {
      for (const pending of task.interrupts) {
        const value: unknown = pending.value;
        if (pending.id && isApprovalInterruptValue(value)) {
          paused.push({
            approvalId: pending.id,
            toolCallId: value.toolCallId,
            name: value.name,
            action: value.action,
            input: JSON.stringify(value.input ?? {}),
            expiresAt: value.expiresAt,
          });
        }
      }
    }
    return paused;
  }

  private async buildActionsTools(
    agentActions: ActionsServiceAction[],
    peerAgentTools: PeerAgentToolInstance[],
    credentials: BackstageCredentials,
    interactive: boolean,
  ) {
    const approval = this.langGraphAgentConfig.approval;
    const timeoutMinutes =
      approval?.timeoutMinutes ?? DEFAULT_APPROVAL_TIMEOUT_MINUTES;
    const tools = agentActions.map(action => {
      const gated = requiresApproval(action, {
        required: approval?.required ?? [],
        destructive: approval?.destructive ?? 'require',
        timeoutMinutes,
      });
      return new DynamicStructuredTool({
        get name() {
          return action.name;
        },
        description: action.description,
        schema: action.schema.input,
        func: async (input, _runManager, config) => {
          if (gated) {
            if (!interactive) {
              throw new Error(
                `Approval is required to run ${action.id} but no user is available to give it`,
              );
            }
            // The first statement before any side effect: a resumed run runs
            // this function again from the top.
            const value: ApprovalInterruptValue = {
              kind: 'approval',
              toolCallId:
                (config as { toolCall?: { id?: string } } | undefined)?.toolCall
                  ?.id ?? action.name,
              action: action.id,
              name: action.name,
              input: input as Record<string, unknown>,
              expiresAt: new Date(
                Date.now() + timeoutMinutes * 60_000,
              ).toISOString(),
            };
            const answer = interrupt<ApprovalInterruptValue, ApprovalAnswer>(
              value,
            );
            if (answer.decision !== 'approve') {
              return deniedResult(answer.reason);
            }
          }
          return this.actions.invoke({
            id: action.id,
            input: input as JsonObject,
            credentials,
          });
        },
      });
    });

    const peerAgents = peerAgentTools.map(peer => {
      return new InvokeAgentTool(peer);
    });

    return [...tools, ...peerAgents, ...this.tools];
  }

  private buildSystemPrompt(
    template: string,
    userEntityRef?: CompoundEntityRef,
  ) {
    return new SystemMessage(
      template.replace('{username}', userEntityRef?.name ?? 'unknown'),
    );
  }
}
