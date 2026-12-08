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
// langfuse-langchain loads an ESM dynamic import that crashes the jest worker
jest.mock('langfuse-langchain', () => ({ CallbackHandler: jest.fn() }));
import { MemorySaver } from '@langchain/langgraph';
import { AIMessage, BaseMessage, ToolMessage } from '@langchain/core/messages';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatResult } from '@langchain/core/outputs';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { LangGraphReactAgentType } from './LangGraphReactAgentType';
import { LangGraphAgentApprovalConfig } from './config';

/** Calls the `run` tool once, then answers with the tool's result. */
class ToolCallingModel extends BaseChatModel {
  _llmType() {
    return 'fake-tool-calling';
  }
  bindTools() {
    return this as any;
  }
  async _generate(messages: BaseMessage[]): Promise<ChatResult> {
    const last = messages[messages.length - 1];
    const message =
      last instanceof ToolMessage
        ? new AIMessage(`Result: ${last.content}`)
        : new AIMessage({
            content: '',
            tool_calls: [{ id: 'call-1', name: 'run', args: { x: 1 } }],
          });
    return { generations: [{ text: '', message }] };
  }
}
const action = (id: string, destructive = false) =>
  ({
    id,
    name: id.split(':')[1],
    title: id,
    description: 'Runs it',
    pluginId: id.split(':')[0],
    schema: {
      input: { type: 'object', properties: { x: { type: 'number' } } },
      output: {},
    },
    attributes: { destructive, readOnly: false, idempotent: false },
  } as any);
const credentials = { principal: { type: 'user' } } as any;
async function drain(stream: ReadableStream<ChatEvent>) {
  const events: ChatEvent[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return events;
    events.push(value);
  }
}
function setup(approval?: Partial<LangGraphAgentApprovalConfig>) {
  const invoke = jest.fn().mockResolvedValue('ran');
  const agent = new LangGraphReactAgentType(
    new ToolCallingModel({}),
    { invoke } as any,
    [],
    new MemorySaver(),
    {
      messagesMaxTokens: 0,
      approval: {
        required: ['scaffolder:*'],
        destructive: 'require',
        timeoutMinutes: 5,
        ...approval,
      },
    },
    { memory: 'in-memory', recursionLimit: 25 },
    {},
  );
  const stream = (
    sessionId: string,
    actions: any[],
    options: Record<string, unknown> = {},
  ) =>
    agent
      .stream('go', sessionId, true, actions, [], {} as any, {
        credentials,
        approval: { interactive: true },
        ...options,
      })
      .then(drain);
  const pending = (sessionId: string, actions: any[]) =>
    agent.getPendingApprovals(sessionId, actions, [], { credentials });
  return { invoke, stream, pending };
}
describe('LangGraphReactAgentType approval', () => {
  it('pauses a gated call before it runs, then runs it once approved', async () => {
    const { invoke, stream, pending } = setup();
    const actions = [action('scaffolder:run')];
    const paused = await stream('s1', actions);
    const request = paused.find(e => e.type === 'ApprovalRequestEvent') as any;
    expect(paused.map(e => e.type)).toEqual([
      'ResponseEvent',
      'ToolEvent',
      'ApprovalRequestEvent',
      'DoneEvent',
    ]);
    expect(request).toMatchObject({
      toolCallId: 'call-1',
      name: 'run',
      input: '{"x":1}',
    });
    expect(Date.parse(request.expiresAt)).toBeGreaterThan(Date.now());
    expect(paused[3]).toMatchObject({ finishReason: 'approval' });
    expect(invoke).not.toHaveBeenCalled();
    expect(await pending('s1', actions)).toEqual([
      expect.objectContaining({
        approvalId: request.approvalId,
        action: 'scaffolder:run',
      }),
    ]);
    const resumed = await stream('s1', actions, {
      resume: [{ approvalId: request.approvalId, decision: 'approve' }],
    });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith({
      id: 'scaffolder:run',
      input: { x: 1 },
      credentials,
    });
    expect(resumed).toContainEqual({
      type: 'ToolResultEvent',
      id: 'call-1',
      output: 'ran',
      isError: false,
    });
    expect(resumed[resumed.length - 1]).toMatchObject({
      type: 'DoneEvent',
      finishReason: 'stop',
    });
    expect(await pending('s1', actions)).toEqual([]);
  });
  it('hands the model a plain result when the user rejects, and when it expired', async () => {
    const { invoke, stream } = setup();
    const actions = [action('scaffolder:run')];
    for (const [session, reason, expected] of [
      ['s2', 'not now', /denied this action: not now/],
      ['s3', 'expired', /expired/],
      ['s4', 'superseded', /moved on/],
    ] as const) {
      const paused = await stream(session, actions);
      const { approvalId } = paused.find(
        e => e.type === 'ApprovalRequestEvent',
      ) as any;
      const resumed = await stream(session, actions, {
        resume: [{ approvalId, decision: 'reject', reason }],
      });
      const result = resumed.find(e => e.type === 'ToolResultEvent') as any;
      expect(result.isError).toBe(false);
      expect(result.output).toMatch(expected);
    }
    expect(invoke).not.toHaveBeenCalled();
  });
  it('gates destructive actions by default, and never prompts without a user', async () => {
    const { invoke, stream } = setup({ required: [] });
    const destructive = [action('other:run', true)];
    const paused = await stream('s5', destructive);
    expect(paused.some(e => e.type === 'ApprovalRequestEvent')).toBe(true);
    const refused = await stream('s6', destructive, {
      approval: { interactive: false },
    });
    expect(refused.some(e => e.type === 'ApprovalRequestEvent')).toBe(false);
    expect(refused).toContainEqual(
      expect.objectContaining({
        type: 'ToolResultEvent',
        isError: true,
        output: expect.stringContaining('no user is available'),
      }),
    );
    expect(invoke).not.toHaveBeenCalled();
  });
  it('runs an action that needs no approval straight away', async () => {
    const { invoke, stream } = setup({ destructive: 'skip' });
    const events = await stream('s7', [action('other:run', true)]);
    expect(events.some(e => e.type === 'ApprovalRequestEvent')).toBe(false);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(events[events.length - 1]).toMatchObject({ finishReason: 'stop' });
  });
});
