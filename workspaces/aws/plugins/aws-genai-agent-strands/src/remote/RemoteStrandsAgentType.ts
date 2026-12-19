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
  BedrockAgentCoreClient,
  InvokeAgentRuntimeCommand,
} from '@aws-sdk/client-bedrock-agentcore';
import {
  BedrockAgentCoreControlClient,
  GetAgentRuntimeCommand,
} from '@aws-sdk/client-bedrock-agentcore-control';
import { fromIni } from '@aws-sdk/credential-providers';
import { LoggerService } from '@backstage/backend-plugin-api';
import {
  AgentConfig,
  AgentType,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import {
  AgentModelStatus,
  ChatEvent,
  GenerateResponse,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { StrandsAgentConfig } from '../config';
import { describeProviderError } from '../errors';
import { RemoteEventMapper } from './events';
import { assertRemoteLimits } from './limits';

const MODEL_CHECK_TIMEOUT_MS = 5000;
/** AgentCore Runtime rejects a runtime session id shorter than this. */
const MIN_RUNTIME_SESSION_ID_LENGTH = 33;

type AgentCoreConfig = Extract<
  StrandsAgentConfig['runtime'],
  { type: 'agentcore' }
>;

/** The only two calls the module makes: both read or invoke, none deploys. @internal */
export interface RemoteClients {
  invoke: Pick<BedrockAgentCoreClient, 'send'>;
  control: Pick<BedrockAgentCoreControlClient, 'send'>;
}

function runtimeSessionId(sessionId: string): string {
  const id =
    sessionId.length >= MIN_RUNTIME_SESSION_ID_LENGTH
      ? sessionId
      : `backstage-session-${sessionId}`;
  return id.padEnd(MIN_RUNTIME_SESSION_ID_LENGTH, '0');
}

function regionOf(config: AgentCoreConfig): string | undefined {
  // arn:aws:bedrock-agentcore:<region>:<account>:runtime/<id>
  return config.region ?? (config.runtimeArn.split(':')[3] || undefined);
}

function runtimeIdOf(arn: string): string {
  return arn.split('/').pop() ?? arn;
}

function createClients(config: AgentCoreConfig): RemoteClients {
  const clientConfig = {
    region: regionOf(config),
    ...(config.profile && {
      credentials: fromIni({ profile: config.profile }),
    }),
  };
  return {
    invoke: new BedrockAgentCoreClient(clientConfig),
    control: new BedrockAgentCoreControlClient(clientConfig),
  };
}

async function* readLines(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true as const) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        yield buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
      }
    }
    buffer += decoder.decode();
    if (buffer) {
      yield buffer;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

/**
 * The `strands` agent type running on a deployed Amazon Bedrock AgentCore
 * Runtime. The module only calls the runtime: it never creates, updates or
 * deletes it.
 *
 * The remote agent owns its state, tools and model, so this type implements
 * neither approvals, checkpoints nor follow-ups.
 *
 * @internal
 */
export class RemoteStrandsAgentType implements AgentType {
  private readonly runtime: AgentCoreConfig;

  constructor(
    private readonly options: {
      name: string;
      config: StrandsAgentConfig;
      logger: LoggerService;
      clients?: RemoteClients;
    },
  ) {
    this.runtime = options.config.runtime as AgentCoreConfig;
    this.clients = options.clients ?? createClients(this.runtime);
  }

  private readonly clients: RemoteClients;

  static fromConfig(
    agentConfig: AgentConfig,
    config: StrandsAgentConfig,
    logger: LoggerService,
    clients?: RemoteClients,
  ): RemoteStrandsAgentType {
    assertRemoteLimits(agentConfig, config);
    logger.info(
      `Instantiating strands agent ${agentConfig.name} on AgentCore Runtime`,
    );
    return new RemoteStrandsAgentType({
      name: agentConfig.name,
      config,
      logger,
      clients,
    });
  }

  private async open(
    payload: Record<string, unknown>,
    sessionId: string,
    signal?: AbortSignal,
  ): Promise<ReadableStream<Uint8Array>> {
    const output = await this.clients.invoke.send(
      new InvokeAgentRuntimeCommand({
        agentRuntimeArn: this.runtime.runtimeArn,
        runtimeSessionId: runtimeSessionId(sessionId),
        contentType: 'application/json',
        accept: 'text/event-stream, application/json',
        payload: new TextEncoder().encode(JSON.stringify(payload)),
      }),
      { abortSignal: signal },
    );
    const body = output.response?.transformToWebStream();
    if (!body) {
      throw new Error('The runtime returned no response');
    }
    return body as ReadableStream<Uint8Array>;
  }

  public async stream(
    userMessage: string,
    sessionId: string,
    _newSession: boolean,
    _agentActions: unknown[],
    _peerAgentTools: unknown[],
    _logger: LoggerService,
    options: { signal?: AbortSignal; runContext?: string } & Record<
      string,
      any
    >,
  ): Promise<ReadableStream<ChatEvent>> {
    const { signal } = options;
    const mapper = new RemoteEventMapper(sessionId);
    const prompt = options.runContext
      ? `${options.runContext}\n\n${userMessage}`
      : userMessage;
    let lines: AsyncGenerator<string> | undefined;

    return new ReadableStream<ChatEvent>({
      start(controller) {
        controller.enqueue(mapper.start());
      },
      pull: async controller => {
        try {
          lines ??= readLines(
            await this.open({ prompt, sessionId }, sessionId, signal),
          );
          while (true as const) {
            const { done, value } = await lines.next();
            if (signal?.aborted) {
              controller.close();
              return;
            }
            const mapped = done ? mapper.finish() : mapper.mapLine(value);
            for (const event of mapped) {
              controller.enqueue(event);
            }
            if (done || mapper.finished) {
              controller.close();
              return;
            }
            if (mapped.length > 0) {
              return;
            }
          }
        } catch (error) {
          if (!signal?.aborted) {
            this.options.logger.warn(
              `Agent ${this.options.name}: AgentCore Runtime call failed`,
            );
            controller.enqueue({
              type: 'ErrorEvent',
              message: describeProviderError(error),
            });
          }
          controller.close();
        }
      },
      cancel: async () => {
        await lines?.return(undefined).catch(() => undefined);
      },
    });
  }

  public async generate(
    prompt: string,
    sessionId: string,
    _agentActions: unknown[],
    _peerAgentTools: unknown[],
    _logger: LoggerService,
    options: { responseFormat?: Record<string, any>; signal?: AbortSignal },
  ): Promise<GenerateResponse> {
    const { responseFormat, signal } = options;
    const lines = readLines(
      await this.open(
        { prompt, sessionId, ...(responseFormat && { responseFormat }) },
        sessionId,
        signal,
      ),
    );
    const mapper = new RemoteEventMapper(sessionId);
    let output = '';
    for await (const line of lines) {
      for (const event of mapper.mapLine(line)) {
        if (event.type === 'ChunkEvent') {
          output += event.token;
        } else if (event.type === 'ErrorEvent') {
          throw new Error(event.message);
        }
      }
      if (mapper.finished) {
        break;
      }
    }
    if (!output) {
      throw new Error(`No output messages found for session ${sessionId}`);
    }
    if (!responseFormat) {
      return { output };
    }
    try {
      return { output: JSON.parse(output) };
    } catch {
      throw new Error(
        'The model output did not match the requested response format',
      );
    }
  }

  public describeModel(): AgentModelStatus {
    return {
      provider: 'agentcore',
      modelId: this.runtime.runtimeArn,
      region: regionOf(this.runtime),
      status: 'configured',
    };
  }

  public async checkModel(signal: AbortSignal): Promise<AgentModelStatus> {
    const described = this.describeModel();
    const checkedAt = new Date().toISOString();
    const probe = AbortSignal.any([
      signal,
      AbortSignal.timeout(MODEL_CHECK_TIMEOUT_MS),
    ]);
    try {
      probe.throwIfAborted();
      const runtime = await this.clients.control.send(
        new GetAgentRuntimeCommand({
          agentRuntimeId: runtimeIdOf(this.runtime.runtimeArn),
        }),
        { abortSignal: probe },
      );
      if (runtime.status === 'READY') {
        return { ...described, status: 'connected', checkedAt };
      }
      return {
        ...described,
        status: 'unreachable',
        checkedAt,
        message: `Runtime status is ${runtime.status ?? 'unknown'}${
          runtime.failureReason
            ? `: ${describeProviderError({ message: runtime.failureReason })}`
            : ''
        }`,
      };
    } catch (error) {
      return {
        ...described,
        status: 'unreachable',
        checkedAt,
        message: describeProviderError(error),
      };
    }
  }
}
