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
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ConflictError, InputError } from '@backstage/errors';
import {
  ChatEvent,
  ChatSession,
  ConversationTurn,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { Agent } from '../agent/Agent';
import { SessionStore } from '../database';
import { DefaultAgentService } from './DefaultAgentService';

const owner = 'user:default/guest';
const credentials = mockCredentials.user(owner);
const userInfo = mockServices.userInfo.mock({
  getUserInfo: jest.fn().mockResolvedValue({
    userEntityRef: owner,
    ownershipEntityRefs: [],
  }),
});
function events(list: ChatEvent[]) {
  return new ReadableStream<ChatEvent>({
    start(controller) {
      list.forEach(e => controller.enqueue(e));
      controller.close();
    },
  });
}
async function drain(stream: ReadableStream<ChatEvent>) {
  const reader = stream.getReader();
  const out: ChatEvent[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out;
    out.push(value);
  }
}
const pausedTurn = (): ConversationTurn => {
  const call = {
    id: 'c1',
    name: 'run',
    input: '{"x":1}',
    approval: {
      id: 'a1',
      state: 'pending' as const,
      requestedAt: '2026-01-01T00:00:00.000Z',
    },
  };
  return {
    role: 'assistant',
    content: 'Let me do that.',
    toolInvocations: [call],
    parts: [
      { type: 'text', text: 'Let me do that.' },
      { type: 'tool-call', ...call },
    ],
  };
};
const request = (override: Record<string, unknown> = {}) => ({
  approvalId: 'a1',
  toolCallId: 'c1',
  name: 'run',
  action: 'scaffolder:run',
  input: '{"x":1}',
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  available: true,
  ...override,
});
describe('DefaultAgentService tool approval', () => {
  const logger = mockServices.logger.mock();
  let agent: jest.Mocked<Agent>;
  let store: jest.Mocked<SessionStore>;
  let auditEvent: { success: jest.Mock; fail: jest.Mock };
  let createEvent: jest.Mock;
  let service: DefaultAgentService;
  beforeEach(() => {
    agent = {
      stream: jest.fn(),
      getPendingApprovals: jest.fn(),
      getName: jest.fn().mockReturnValue('testAgent'),
      getDescription: jest.fn().mockReturnValue('Test Agent'),
    } as unknown as jest.Mocked<Agent>;
    store = {
      getSession: jest.fn().mockResolvedValue({
        sessionId: 's1',
        principal: owner,
      } as ChatSession),
      getLastTurn: jest
        .fn()
        .mockResolvedValue({ sequence: 3, turn: pausedTurn() }),
      getTurns: jest.fn(),
      updateTurn: jest.fn().mockResolvedValue(true),
      appendTurns: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<SessionStore>;
    auditEvent = { success: jest.fn(), fail: jest.fn() };
    createEvent = jest.fn().mockResolvedValue(auditEvent);
    service = new DefaultAgentService(
      logger,
      userInfo,
      new Map([['testAgent', agent]]),
      store,
      [],
      undefined,
      undefined,
      { createEvent },
    );
  });
  const resume = (
    decision: 'approve' | 'reject' = 'approve',
    reason?: string,
  ) =>
    service.stream('', {
      agentName: 'testAgent',
      sessionId: 's1',
      credentials,
      canApprove: true,
      resume: [{ approvalId: 'a1', decision, ...(reason && { reason }) }],
    });
  it('continues the paused turn with the decision, stores it in place and audits it', async () => {
    agent.getPendingApprovals.mockResolvedValue([request()]);
    agent.stream.mockResolvedValue(
      events([
        { type: 'ResponseEvent', sessionId: 's1' },
        { type: 'ToolResultEvent', id: 'c1', output: 'ran', isError: false },
        { type: 'ChunkEvent', token: 'Done.' },
        { type: 'DoneEvent', finishReason: 'stop', messageId: 'm1' },
      ]),
    );
    await drain(await resume());
    expect(agent.stream).toHaveBeenCalledWith(
      '',
      's1',
      false,
      expect.any(Array),
      expect.objectContaining({
        resume: [{ approvalId: 'a1', decision: 'approve' }],
        approval: { interactive: true },
      }),
    );
    expect(store.appendTurns).not.toHaveBeenCalled();
    expect(store.updateTurn).toHaveBeenCalledWith(
      'testAgent',
      's1',
      owner,
      3,
      expect.objectContaining({
        content: 'Let me do that.\n\nDone.',
        parts: [
          { type: 'text', text: 'Let me do that.' },
          expect.objectContaining({
            type: 'tool-call',
            output: 'ran',
            approval: expect.objectContaining({ id: 'a1', state: 'approved' }),
          }),
          { type: 'text', text: 'Done.' },
        ],
      }),
    );
    expect(createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: 'tool-approval',
        meta: expect.objectContaining({
          approvalId: 'a1',
          action: 'scaffolder:run',
          decision: 'approve',
          user: owner,
        }),
      }),
    );
    expect(JSON.stringify(createEvent.mock.calls)).not.toContain('"x"');
    expect(auditEvent.success).toHaveBeenCalled();
  });
  it('turns an approval that expired into a rejection', async () => {
    agent.getPendingApprovals.mockResolvedValue([
      request({ expiresAt: new Date(Date.now() - 1000).toISOString() }),
    ]);
    agent.stream.mockResolvedValue(events([]));
    await drain(await resume());
    expect(agent.stream).toHaveBeenCalledWith(
      '',
      's1',
      false,
      expect.any(Array),
      expect.objectContaining({
        resume: [{ approvalId: 'a1', decision: 'reject', reason: 'expired' }],
      }),
    );
    expect(store.updateTurn.mock.calls[0][4].parts![1]).toEqual(
      expect.objectContaining({
        approval: expect.objectContaining({
          state: 'expired',
          reason: 'expired',
        }),
      }),
    );
  });
  it('refuses answers that do not match what is pending, and frees the conversation', async () => {
    agent.stream.mockResolvedValue(events([]));
    agent.getPendingApprovals.mockResolvedValue([]);
    await expect(resume()).rejects.toThrow(ConflictError);
    agent.getPendingApprovals.mockResolvedValue([
      request({ approvalId: 'other' }),
    ]);
    await expect(resume()).rejects.toThrow(ConflictError);
    agent.getPendingApprovals.mockResolvedValue([
      request({ available: false }),
    ]);
    await expect(resume()).rejects.toThrow(/no longer available/);
    // A rejection never needs the action, so an unavailable one can be denied.
    agent.getPendingApprovals.mockResolvedValue([
      request({ available: false }),
    ]);
    await drain(await resume('reject', 'no'));
    expect(agent.stream).toHaveBeenCalledTimes(1);
    await expect(
      service.stream('', {
        agentName: 'testAgent',
        credentials,
        resume: [{ approvalId: 'a1', decision: 'approve' }],
      }),
    ).rejects.toThrow(InputError);
  });
  it('rejects pending approvals as superseded before it takes a new message', async () => {
    agent.getPendingApprovals
      .mockResolvedValueOnce([request()])
      .mockResolvedValueOnce([]);
    agent.stream
      .mockResolvedValueOnce(events([{ type: 'ChunkEvent', token: 'ignored' }]))
      .mockResolvedValueOnce(
        events([{ type: 'ChunkEvent', token: 'Fresh answer' }]),
      );
    const result = await drain(
      await service.stream('Something else', {
        agentName: 'testAgent',
        sessionId: 's1',
        credentials,
        canApprove: true,
      }),
    );
    expect(result).toEqual([{ type: 'ChunkEvent', token: 'Fresh answer' }]);
    expect(agent.stream.mock.calls[0]).toEqual([
      '',
      's1',
      false,
      expect.any(Array),
      expect.objectContaining({
        resume: [
          { approvalId: 'a1', decision: 'reject', reason: 'superseded' },
        ],
      }),
    ]);
    expect(agent.stream.mock.calls[1][0]).toBe('Something else');
    expect(store.updateTurn.mock.calls[0][4].parts![1]).toEqual(
      expect.objectContaining({
        approval: expect.objectContaining({ state: 'superseded' }),
      }),
    );
  });
  it('never offers approval to a client that did not ask, or to a service', async () => {
    agent.stream.mockResolvedValue(events([]));
    store.getLastTurn.mockResolvedValue(undefined);
    await drain(
      await service.stream('hi', {
        agentName: 'testAgent',
        sessionId: 's1',
        credentials,
      }),
    );
    expect(agent.stream.mock.calls[0][4]).not.toHaveProperty('approval');
  });
  it('reports an approval the checkpoint no longer holds as lost', async () => {
    store.getTurns.mockResolvedValue([
      { role: 'user', content: 'go' },
      pausedTurn(),
    ]);
    agent.getPendingApprovals.mockResolvedValue([]);
    const turns = await service.getConversationTurns({
      agentName: 'testAgent',
      sessionId: 's1',
      credentials,
    });
    expect(turns![1].parts![1]).toEqual(
      expect.objectContaining({
        approval: expect.objectContaining({ state: 'lost' }),
      }),
    );
  });
});
