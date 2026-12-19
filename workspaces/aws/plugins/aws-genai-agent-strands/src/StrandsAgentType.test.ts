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
  BaseModelConfig,
  Model,
  type Message,
  type ModelStreamEvent,
  type StreamOptions,
} from '@strands-agents/sdk';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { StrandsAgentConfig } from './config';
import { StrandsAgentType } from './StrandsAgentType';
import { memorySnapshotStorage } from './__testUtils__';

type Script = (
  messages: Message[],
  options?: StreamOptions,
) => AsyncIterable<ModelStreamEvent>;

class ScriptedModel extends Model<BaseModelConfig> {
  readonly calls: Array<{ messages: Message[]; options?: StreamOptions }> = [];

  constructor(private readonly script: Script) {
    super();
  }

  updateConfig(): void {}

  getConfig(): BaseModelConfig {
    return { modelId: 'scripted' };
  }

  stream(messages: Message[], options?: StreamOptions) {
    this.calls.push({ messages, options });
    return this.script(messages, options);
  }
}

async function* reply(...chunks: string[]): AsyncGenerator<ModelStreamEvent> {
  yield { type: 'modelMessageStartEvent', role: 'assistant' };
  yield { type: 'modelContentBlockStartEvent' };
  for (const text of chunks) {
    yield {
      type: 'modelContentBlockDeltaEvent',
      delta: { type: 'textDelta', text },
    };
  }
  yield { type: 'modelContentBlockStopEvent' };
  yield { type: 'modelMessageStopEvent', stopReason: 'endTurn' };
}

const config: StrandsAgentConfig = {
  model: { provider: 'bedrock', region: 'us-east-1', modelId: 'm1' },
  state: { type: 'database' },
  runtime: { type: 'in-process' },
  approval: { required: [], destructive: 'require', timeoutMinutes: 30 },
  tracing: { enabled: false },
};

function createAgent(
  model: Model,
  extra: Partial<ConstructorParameters<typeof StrandsAgentType>[0]> = {},
) {
  return new StrandsAgentType({
    actions: {} as any,
    tools: [],
    snapshotStorage: memorySnapshotStorage(),
    name: 'support',
    prompt: 'You help {username}.',
    config,
    model,
    logger: mockServices.logger.mock(),
    ...extra,
  });
}

const credentials = mockCredentials.user();
const callOptions = (extra: object = {}) => ({
  credentials,
  userEntityRef: { kind: 'user', namespace: 'default', name: 'ada' },
  ...extra,
});

async function collect(stream: ReadableStream<ChatEvent>) {
  const events: ChatEvent[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return events;
    }
    events.push(value);
  }
}

const run = (agent: StrandsAgentType, options: object = {}, text = 'hi') =>
  agent.stream(
    text,
    's1',
    true,
    [],
    [],
    mockServices.logger.mock(),
    callOptions(options),
  );

describe('StrandsAgentType', () => {
  it('streams the answer, with the system prompt and run context of this run only', async () => {
    const model = new ScriptedModel(() => reply('Hel', 'lo'));
    const agent = createAgent(model);

    const events = await collect(
      await run(agent, { runContext: 'It is noon.' }),
    );

    expect(events).toEqual([
      { type: 'ResponseEvent', sessionId: 's1' },
      { type: 'ChunkEvent', token: 'Hel' },
      { type: 'ChunkEvent', token: 'lo' },
      {
        type: 'DoneEvent',
        finishReason: 'stop',
        messageId: expect.any(String),
      },
    ]);
    expect(model.calls[0].options?.systemPrompt).toBe(
      'You help ada.\n\nIt is noon.',
    );

    // A second run builds a new agent: nothing of the run context is kept.
    await collect(await run(agent));
    expect(model.calls[1].options?.systemPrompt).toBe('You help ada.');
  });

  it('ends the stream with an error event that carries no secret', async () => {
    const model = new ScriptedModel(() => {
      throw Object.assign(
        new Error('Incorrect API key provided: sk-live-1234567890abcdef'),
        { name: 'AuthenticationError', status: 401 },
      );
    });

    const events = await collect(await run(createAgent(model)));

    expect(events[0]).toEqual({ type: 'ResponseEvent', sessionId: 's1' });
    const last = events.at(-1) as Extract<ChatEvent, { type: 'ErrorEvent' }>;
    expect(last.type).toBe('ErrorEvent');
    expect(last.message).toContain('status 401');
    expect(last.message).not.toContain('sk-live');
  });

  it('stops without further events when the caller aborts', async () => {
    const abort = new AbortController();
    const model = new ScriptedModel(async function* slowReply() {
      yield* reply('first');
      abort.abort();
      // Never reached by a stopped run.
      yield {
        type: 'modelContentBlockDeltaEvent',
        delta: { type: 'textDelta', text: 'late' },
      };
    });

    const events = await collect(
      await run(createAgent(model), { signal: abort.signal }),
    );

    expect(events.map(e => e.type)).toEqual(['ResponseEvent', 'ChunkEvent']);
    expect(JSON.stringify(events)).not.toContain('late');
  });

  it('generates the final text', async () => {
    const model = new ScriptedModel(() => reply('The ', 'answer'));

    await expect(
      createAgent(model).generate(
        'q',
        's1',
        [],
        [],
        mockServices.logger.mock(),
        callOptions(),
      ),
    ).resolves.toEqual({ output: 'The answer' });
  });

  it('fails instead of returning a partial result when the output does not match the response format', async () => {
    const model = new ScriptedModel(() => reply('not structured'));

    await expect(
      createAgent(model).generate(
        'q',
        's1',
        [],
        [],
        mockServices.logger.mock(),
        callOptions({
          responseFormat: {
            type: 'object',
            properties: { n: { type: 'number' } },
            required: ['n'],
          },
        }),
      ),
    ).rejects.toThrow(/did not match/);
  });

  it('describes the model without a network call and reports it unreachable without throwing', async () => {
    const failing = new ScriptedModel(() => {
      throw Object.assign(new Error('no route'), { name: 'NetworkError' });
    });
    const agent = createAgent(failing);

    expect(agent.describeModel()).toEqual({
      provider: 'bedrock',
      modelId: 'm1',
      region: 'us-east-1',
      status: 'configured',
    });
    expect(failing.calls).toHaveLength(0);

    await expect(
      agent.checkModel(new AbortController().signal),
    ).resolves.toMatchObject({
      status: 'unreachable',
      message: expect.stringContaining('no route'),
      checkedAt: expect.any(String),
    });
    await expect(
      createAgent(new ScriptedModel(() => reply('p'))).checkModel(
        new AbortController().signal,
      ),
    ).resolves.toMatchObject({ status: 'connected' });
    await expect(
      createAgent(new ScriptedModel(() => reply('p'))).checkModel(
        AbortSignal.abort(),
      ),
    ).resolves.toMatchObject({ status: 'unreachable' });
  });

  it('suggests at most count follow-ups, none when the answer is not JSON, and stops on abort', async () => {
    const followUp = (text: string) =>
      createAgent(new ScriptedModel(() => reply(text)), {
        followUpModel: () => new ScriptedModel(() => reply(text)),
      });
    const input = { userMessage: 'u', reply: 'r' };
    const options = (signal = new AbortController().signal) => ({
      count: 2,
      signal,
    });

    await expect(
      followUp('["a", " b ", "c"]').suggestFollowUps(input, options()),
    ).resolves.toEqual(['a', 'b']);
    await expect(
      followUp('sorry, no').suggestFollowUps(input, options()),
    ).resolves.toEqual([]);
    await expect(
      followUp('[1, 2').suggestFollowUps(input, options()),
    ).resolves.toEqual([]);
    await expect(
      followUp('["a"]').suggestFollowUps(input, options(AbortSignal.abort())),
    ).rejects.toThrow();
  });

  it('keeps the conversation of a session between calls, and only that session', async () => {
    const model = new ScriptedModel(() => reply('ok'));
    const agent = createAgent(model);
    const ask = (session: string) =>
      agent.stream(
        'hi',
        session,
        true,
        [],
        [],
        mockServices.logger.mock(),
        callOptions(),
      );

    await collect(await ask('s1'));
    await collect(await ask('s1'));
    await collect(await ask('s2'));

    expect(model.calls.map(c => c.messages.length)).toEqual([1, 3, 1]);
  });

  it('lets the model call a bridged registry action as the caller', async () => {
    let turn = 0;
    const model = new ScriptedModel(async function* toolThenAnswer() {
      turn += 1;
      if (turn === 1) {
        yield { type: 'modelMessageStartEvent', role: 'assistant' };
        yield {
          type: 'modelContentBlockStartEvent',
          start: { type: 'toolUseStart', name: 'get', toolUseId: 't1' },
        } as any;
        yield {
          type: 'modelContentBlockDeltaEvent',
          delta: { type: 'toolUseInputDelta', input: '{"q":"x"}' },
        } as any;
        yield { type: 'modelContentBlockStopEvent' };
        yield { type: 'modelMessageStopEvent', stopReason: 'toolUse' };
        return;
      }
      yield* reply('done');
    });
    const invoke = jest.fn(async () => ({ output: { hit: true } }));
    const agent = createAgent(model, { actions: { invoke } as any });

    const events = await collect(
      await agent.stream(
        'find',
        's1',
        true,
        [
          {
            id: 'catalog:get',
            pluginId: 'catalog',
            name: 'get',
            title: 'Get',
            description: 'Gets',
            schema: { input: { type: 'object' }, output: {} },
            attributes: {
              readOnly: true,
              destructive: false,
              idempotent: true,
            },
          },
        ],
        [],
        mockServices.logger.mock(),
        callOptions(),
      ),
    );

    expect(invoke).toHaveBeenCalledWith({
      id: 'catalog:get',
      input: { q: 'x' },
      credentials,
    });
    expect(events.map(e => e.type)).toEqual(
      expect.arrayContaining(['ToolEvent', 'ToolResultEvent', 'ChunkEvent']),
    );
  });
});
