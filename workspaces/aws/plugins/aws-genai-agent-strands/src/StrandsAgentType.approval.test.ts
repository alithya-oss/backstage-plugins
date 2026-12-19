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
} from '@strands-agents/sdk';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ActionsServiceAction } from '@backstage/backend-plugin-api/alpha';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { StrandsAgentConfig } from './config';
import { StrandsAgentType } from './StrandsAgentType';
import { memorySnapshotStorage } from './__testUtils__';

/** Calls the `run` tool on its first call, then answers with what it saw. */
class ToolCallingModel extends Model<BaseModelConfig> {
  readonly calls: Message[][] = [];

  updateConfig(): void {}

  getConfig(): BaseModelConfig {
    return { modelId: 'scripted' };
  }

  async *stream(messages: Message[]): AsyncGenerator<ModelStreamEvent> {
    this.calls.push(messages);
    yield { type: 'modelMessageStartEvent', role: 'assistant' };
    const last = messages[messages.length - 1];
    const result = last.content.find(block => block.type === 'toolResultBlock');
    if (result) {
      const text = JSON.stringify((result as any).content);
      yield { type: 'modelContentBlockStartEvent' };
      yield {
        type: 'modelContentBlockDeltaEvent',
        delta: { type: 'textDelta', text: `tool said ${text}` },
      };
      yield { type: 'modelContentBlockStopEvent' };
      yield { type: 'modelMessageStopEvent', stopReason: 'endTurn' };
      return;
    }
    yield {
      type: 'modelContentBlockStartEvent',
      start: { type: 'toolUseStart', name: 'run', toolUseId: 't1' },
    };
    yield {
      type: 'modelContentBlockDeltaEvent',
      delta: { type: 'toolUseInputDelta', input: '{"q":"x"}' },
    };
    yield { type: 'modelContentBlockStopEvent' };
    yield { type: 'modelMessageStopEvent', stopReason: 'toolUse' };
  }
}

const gatedAction: ActionsServiceAction = {
  id: 'scaffolder:run',
  pluginId: 'scaffolder',
  name: 'run',
  title: 'Run',
  description: 'Runs a template',
  schema: {
    input: { type: 'object', properties: { q: { type: 'string' } } },
    output: {},
  },
  attributes: { readOnly: false, destructive: false, idempotent: false },
};

const config = (timeoutMinutes = 30): StrandsAgentConfig => ({
  model: { provider: 'bedrock', region: 'us-east-1', modelId: 'm1' },
  state: { type: 'database' },
  runtime: { type: 'in-process' },
  approval: {
    required: ['scaffolder:*'],
    destructive: 'require',
    timeoutMinutes,
  },
  tracing: { enabled: false },
});

const ada = mockCredentials.user('user:default/ada');
const bob = mockCredentials.user('user:default/bob');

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

function setup(timeoutMinutes?: number) {
  const snapshotStorage = memorySnapshotStorage();
  const invoke = jest.fn(async () => ({ output: 'ran' }));
  const model = new ToolCallingModel();
  // A new object over the same storage is a backend that restarted.
  const create = () =>
    new StrandsAgentType({
      name: 'support',
      config: config(timeoutMinutes),
      model,
      logger: mockServices.logger.mock(),
      actions: { invoke } as any,
      tools: [],
      snapshotStorage,
    });
  const start = async (
    agent: StrandsAgentType,
    options: object = { approval: { interactive: true } },
  ) =>
    collect(
      await agent.stream(
        'use the tool',
        's1',
        true,
        [gatedAction],
        [],
        mockServices.logger.mock(),
        { credentials: ada, ...options },
      ),
    );
  const resume = async (
    agent: StrandsAgentType,
    decision: 'approve' | 'reject',
    reason?: string,
  ) =>
    collect(
      await agent.stream(
        '',
        's1',
        false,
        [gatedAction],
        [],
        mockServices.logger.mock(),
        {
          credentials: bob,
          approval: { interactive: true },
          resume: [
            {
              approvalId: 'hook:beforeToolCall:t1:approval',
              decision,
              ...(reason && { reason }),
            },
          ],
        },
      ),
    );
  return { create, start, resume, invoke, model };
}

const text = (events: ChatEvent[]) =>
  events.flatMap(e => (e.type === 'ChunkEvent' ? [e.token] : [])).join('');

describe('StrandsAgentType tool approval', () => {
  it('refuses a gated tool without pausing when no user can answer', async () => {
    const { create, start, invoke } = setup();

    const events = await start(create(), {});

    expect(invoke).not.toHaveBeenCalled();
    expect(events.map(e => e.type)).not.toContain('ApprovalRequestEvent');
    expect(text(events)).toContain('no user is available');
    expect(events[events.length - 1]).toMatchObject({
      type: 'DoneEvent',
      finishReason: 'stop',
    });
  });

  it('pauses before the side effect and reports the pending approval from the snapshot', async () => {
    const { create, start, invoke, model } = setup();
    const agent = create();

    const events = await start(agent);
    const calls = model.calls.length;
    const pending = await create().getPendingApprovals('s1', [], [], {
      credentials: ada,
    });

    expect(invoke).not.toHaveBeenCalled();
    expect(events.map(e => e.type)).toEqual([
      'ResponseEvent',
      'ToolEvent',
      'ApprovalRequestEvent',
      'DoneEvent',
    ]);
    expect(events[2]).toEqual({
      type: 'ApprovalRequestEvent',
      approvalId: 'hook:beforeToolCall:t1:approval',
      toolCallId: 't1',
      name: 'run',
      input: '{"q":"x"}',
      expiresAt: expect.any(String),
    });
    expect(events[3]).toMatchObject({
      type: 'DoneEvent',
      finishReason: 'approval',
    });
    expect(pending).toEqual([
      {
        approvalId: 'hook:beforeToolCall:t1:approval',
        toolCallId: 't1',
        name: 'run',
        action: 'scaffolder:run',
        input: '{"q":"x"}',
        expiresAt: expect.any(String),
      },
    ]);
    // Reading the approvals calls no model.
    expect(model.calls).toHaveLength(calls);
    expect(
      await agent.getPendingApprovals('unknown', [], [], {} as any),
    ).toEqual([]);
  });

  it('runs the tool as the approving user when a restarted backend resumes', async () => {
    const { create, start, resume, invoke } = setup();
    await start(create());

    const events = await resume(create(), 'approve');

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'scaffolder:run',
        input: { q: 'x' },
        credentials: bob,
      }),
    );
    expect(text(events)).toContain('tool said');
    expect(events[events.length - 1]).toMatchObject({
      type: 'DoneEvent',
      finishReason: 'stop',
    });
    expect(
      await create().getPendingApprovals('s1', [], [], { credentials: bob }),
    ).toEqual([]);
  });

  it.each([
    ['reject', 'too risky', 'The user denied this action: too risky'],
    ['reject', undefined, 'The user denied this action.'],
    ['reject', 'superseded', 'The user moved on before answering'],
  ] as const)(
    'does not run a tool that was %s (%s) and tells the model',
    async (decision, reason, expected) => {
      const { create, start, resume, invoke } = setup();
      await start(create());

      const events = await resume(create(), decision, reason);

      expect(invoke).not.toHaveBeenCalled();
      expect(text(events)).toContain(expected);
    },
  );

  it('treats an approval given after expiry as expired', async () => {
    const { create, start, resume, invoke } = setup(-1);
    await start(create());

    const events = await resume(create(), 'approve');

    expect(invoke).not.toHaveBeenCalled();
    expect(text(events)).toContain('expired before the user answered');
  });

  it('refuses a resume with nothing to answer', async () => {
    const { create, resume } = setup();

    await expect(resume(create(), 'approve')).rejects.toThrow(
      /no pending approval/,
    );
  });
});
