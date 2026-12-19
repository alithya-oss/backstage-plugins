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

import { GetAgentRuntimeCommand } from '@aws-sdk/client-bedrock-agentcore-control';
import { InvokeAgentRuntimeCommand } from '@aws-sdk/client-bedrock-agentcore';
import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { StrandsAgentConfig } from '../config';
import { RemoteStrandsAgentType } from './RemoteStrandsAgentType';
import { assertRemoteLimits } from './limits';
import { readStrandsAgentConfig } from '../config';

const ARN = 'arn:aws:bedrock-agentcore:eu-west-1:123456789012:runtime/agent-1';

const config: StrandsAgentConfig = {
  state: { type: 'database' },
  runtime: { type: 'agentcore', runtimeArn: ARN },
  approval: { required: [], destructive: 'require', timeoutMinutes: 30 },
  tracing: { enabled: false },
};

function body(...lines: string[]) {
  const bytes = new TextEncoder().encode(lines.join('\n'));
  return {
    response: {
      transformToWebStream: () =>
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(bytes);
            controller.close();
          },
        }),
    },
  };
}

function createAgent(send: jest.Mock, control: jest.Mock = jest.fn()) {
  return new RemoteStrandsAgentType({
    name: 'remote',
    config,
    logger: mockServices.logger.mock(),
    clients: { invoke: { send } as any, control: { send: control } as any },
  });
}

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

const run = (agent: RemoteStrandsAgentType, signal?: AbortSignal) =>
  agent.stream(
    'hello',
    'a-session-id',
    true,
    [],
    [],
    mockServices.logger.mock(),
    {
      signal,
    },
  );

describe('RemoteStrandsAgentType', () => {
  it('invokes the runtime with the session id and maps its answer, ignoring unknown kinds', async () => {
    const send = jest
      .fn()
      .mockResolvedValue(
        body(
          'data: {"type":"text","token":"Hel"}',
          '',
          'event: ping',
          'data: {"type":"future-kind","x":1}',
          'data: {"type":"tool","id":"t1","name":"search","input":{"q":"a"}}',
          'data: {"type":"toolResult","id":"t1","output":"found","isError":false}',
          '{"type":"text","token":"lo"}',
          'data: {"type":"done"}',
        ),
      );

    const events = await collect(await run(createAgent(send)));

    const command = send.mock.calls[0][0] as InvokeAgentRuntimeCommand;
    expect(command).toBeInstanceOf(InvokeAgentRuntimeCommand);
    expect(command.input.agentRuntimeArn).toBe(ARN);
    expect(command.input.runtimeSessionId).toHaveLength(33);
    expect(
      JSON.parse(new TextDecoder().decode(command.input.payload as Uint8Array)),
    ).toEqual({ prompt: 'hello', sessionId: 'a-session-id' });
    expect(events.map(e => e.type)).toEqual([
      'ResponseEvent',
      'ChunkEvent',
      'ToolEvent',
      'ToolResultEvent',
      'ChunkEvent',
      'DoneEvent',
    ]);
    expect(events[2]).toEqual({
      type: 'ToolEvent',
      id: 't1',
      name: 'search',
      input: '{"q":"a"}',
    });
    expect(events[3]).toMatchObject({
      id: 't1',
      output: 'found',
      isError: false,
    });
  });

  it('ends a stream the runtime closed without done, and reports a runtime error event', async () => {
    const closed = createAgent(
      jest.fn().mockResolvedValue(body('{"type":"text","token":"x"}')),
    );
    expect((await collect(await run(closed))).map(e => e.type)).toEqual([
      'ResponseEvent',
      'ChunkEvent',
      'DoneEvent',
    ]);

    const failing = createAgent(
      jest
        .fn()
        .mockResolvedValue(
          body('{"type":"error","message":"boom Bearer abc.def"}'),
        ),
    );
    const events = await collect(await run(failing));
    expect(events.at(-1)).toMatchObject({ type: 'ErrorEvent' });
    expect(JSON.stringify(events)).not.toContain('abc.def');
  });

  it('emits an error event with the reason when the runtime is unreachable, and keeps running', async () => {
    const error = Object.assign(new Error('not allowed'), {
      name: 'AccessDeniedException',
      $metadata: { httpStatusCode: 403 },
    });
    const agent = createAgent(jest.fn().mockRejectedValue(error));

    const events = await collect(await run(agent));

    expect(events).toEqual([
      { type: 'ResponseEvent', sessionId: 'a-session-id' },
      {
        type: 'ErrorEvent',
        message:
          'Request failed (status 403): AccessDeniedException: not allowed',
      },
    ]);
  });

  it('passes the abort signal to the call and stays quiet when the caller aborts', async () => {
    const abort = new AbortController();
    const send = jest.fn().mockImplementation(async () => {
      abort.abort();
      throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    });

    const events = await collect(await run(createAgent(send), abort.signal));

    expect(send.mock.calls[0][1].abortSignal).toBe(abort.signal);
    expect(events).toEqual([
      { type: 'ResponseEvent', sessionId: 'a-session-id' },
    ]);
  });

  it('generates text or a parsed response format', async () => {
    const text = createAgent(
      jest
        .fn()
        .mockResolvedValue(
          body('{"type":"text","token":"hi"}', '{"type":"done"}'),
        ),
    );
    await expect(
      text.generate('p', 's', [], [], mockServices.logger.mock(), {} as any),
    ).resolves.toEqual({ output: 'hi' });

    const json = createAgent(
      jest
        .fn()
        .mockResolvedValue(body('{"type":"text","token":"{\\"a\\":1}"}')),
    );
    await expect(
      json.generate('p', 's', [], [], mockServices.logger.mock(), {
        responseFormat: { type: 'object' },
      } as any),
    ).resolves.toEqual({ output: { a: 1 } });
  });

  it('omits the capabilities a remote agent cannot offer', () => {
    const agent: any = createAgent(jest.fn());

    expect(agent.getPendingApprovals).toBeUndefined();
    expect(agent.getCheckpointId).toBeUndefined();
    expect(agent.hasCheckpoint).toBeUndefined();
    expect(agent.suggestFollowUps).toBeUndefined();
    expect(agent.describeModel()).toEqual({
      provider: 'agentcore',
      modelId: ARN,
      region: 'eu-west-1',
      status: 'configured',
    });
  });

  it('reads the runtime status with a read-only call and never sends a create, update or delete', async () => {
    const control = jest
      .fn()
      .mockResolvedValueOnce({ status: 'READY' })
      .mockResolvedValueOnce({
        status: 'CREATE_FAILED',
        failureReason: 'image missing',
      })
      .mockRejectedValueOnce(new Error('denied'));
    const send = jest.fn().mockResolvedValue(body('{"type":"done"}'));
    const agent = createAgent(send, control);
    const signal = new AbortController().signal;

    const ready = await agent.checkModel(signal);
    const notReady = await agent.checkModel(signal);
    const failed = await agent.checkModel(signal);
    await collect(await run(agent));

    expect(ready.status).toBe('connected');
    expect(notReady).toMatchObject({
      status: 'unreachable',
      message: expect.stringContaining('CREATE_FAILED'),
    });
    expect(failed.status).toBe('unreachable');
    const sent = [...control.mock.calls, ...send.mock.calls].map(c => c[0]);
    expect(sent.length).toBeGreaterThan(0);
    for (const command of sent) {
      expect(
        command instanceof GetAgentRuntimeCommand ||
          command instanceof InvokeAgentRuntimeCommand,
      ).toBe(true);
    }
    expect(control.mock.calls[0][0].input).toEqual({
      agentRuntimeId: 'agent-1',
    });
  });
});

describe('assertRemoteLimits', () => {
  const agent = (extra: object = {}) => ({
    name: 'remote',
    tools: [],
    actions: [],
    peerAgents: [],
    ...extra,
  });

  it('refuses state, tools, actions and peerAgents naming the key', () => {
    const read = (strands: object) =>
      readStrandsAgentConfig(
        'remote',
        new ConfigReader({
          strands: {
            runtime: { type: 'agentcore', agentcore: { runtimeArn: ARN } },
            ...strands,
          },
        }),
      );

    expect(() => read({ state: { type: 'database' } })).toThrow(
      /genai\.agents\.remote\.strands\.state/,
    );
    expect(() =>
      assertRemoteLimits(agent({ tools: ['agent:x'] }), config),
    ).toThrow(/genai\.agents\.remote\.tools/);
    expect(() =>
      assertRemoteLimits(agent({ actionFilter: { include: ['a:*'] } }), config),
    ).toThrow(/genai\.agents\.remote\.tools/);
    expect(() => assertRemoteLimits(agent({ actions: ['a'] }), config)).toThrow(
      /genai\.agents\.remote\.actions/,
    );
    expect(() =>
      assertRemoteLimits(agent({ peerAgents: ['other'] }), config),
    ).toThrow(/genai\.agents\.remote\.peerAgents/);
    expect(() => assertRemoteLimits(agent(), config)).not.toThrow();
  });
});
