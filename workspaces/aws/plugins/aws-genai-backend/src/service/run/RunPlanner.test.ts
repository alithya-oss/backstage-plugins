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
import type {
  ChatEvent,
  ChatSession,
  ConversationTurn,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import type { Agent } from '../../agent/Agent';
import type { SessionStore } from '../../database';
import { ApprovalAudit } from '../approvalAudit';
import { RunPlanner } from './RunPlanner';

const owner = 'user:default/guest';
const session = { sessionId: 's1', principal: owner } as ChatSession;
const auditContext = { user: owner, agent: 'a', sessionId: 's1' };

const pausedTurn = (): ConversationTurn => {
  const call = {
    id: 'c1',
    name: 'run',
    input: '{}',
    approval: {
      id: 'ap1',
      state: 'pending' as const,
      requestedAt: '2026-01-01T00:00:00.000Z',
    },
  };
  return {
    role: 'assistant',
    content: '',
    toolInvocations: [call],
    parts: [{ type: 'tool-call', ...call }],
  };
};
const pending = () => ({
  approvalId: 'ap1',
  toolCallId: 'c1',
  name: 'run',
  action: 'scaffolder:run',
  input: '{}',
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  available: true,
});
const empty = () =>
  new ReadableStream<ChatEvent>({
    start(controller) {
      controller.close();
    },
  });

/** u0 → a1 → u2 → a3, each turn with the checkpoint it was stored at. */
const conversation: ConversationTurn[] = [
  {
    id: 'u0',
    parentId: null,
    role: 'user',
    content: 'first',
    checkpointId: 'c0',
  },
  {
    id: 'a1',
    parentId: 'u0',
    role: 'assistant',
    content: 'one',
    checkpointId: 'c1',
  },
  {
    id: 'u2',
    parentId: 'a1',
    role: 'user',
    content: 'second',
    checkpointId: 'c2',
  },
  {
    id: 'a3',
    parentId: 'u2',
    role: 'assistant',
    content: 'two',
    checkpointId: 'c3',
  },
];

describe('RunPlanner', () => {
  let agent: jest.Mocked<Agent>;
  let store: jest.Mocked<SessionStore>;
  let planner: RunPlanner;

  const plan = (input: Partial<Parameters<RunPlanner['plan']>[0]> = {}) =>
    planner.plan({
      agent,
      agentName: 'a',
      session,
      newSession: false,
      principal: owner,
      credentials: mockCredentials.user(owner),
      userMessage: 'hello',
      storesTurns: true,
      auditContext,
      ...input,
    });

  beforeEach(() => {
    agent = {
      stream: jest.fn().mockImplementation(async () => empty()),
      getPendingApprovals: jest.fn().mockResolvedValue([]),
      getCheckpointId: jest
        .fn()
        .mockImplementation(async (_: string, which: string) =>
          which === 'first' ? 'c-start' : 'c3',
        ),
      hasCheckpoint: jest.fn().mockResolvedValue(true),
    } as unknown as jest.Mocked<Agent>;
    store = {
      getLastTurn: jest
        .fn()
        .mockResolvedValue({ sequence: 4, turn: conversation[3] }),
      getBranches: jest
        .fn()
        .mockResolvedValue({ turns: conversation, headId: 'a3' }),
      updateTurn: jest.fn().mockResolvedValue(true),
    } as unknown as jest.Mocked<SessionStore>;
    const logger = mockServices.logger.mock();
    planner = new RunPlanner({
      sessionStore: store,
      audit: new ApprovalAudit(logger),
      logger,
      peerTools: () => [],
    });
  });

  it('plans a fresh message in a new conversation without reading it', async () => {
    expect(await plan({ newSession: true, canApprove: true })).toEqual({
      interactive: true,
      branch: { restart: false, prompt: 'hello', storesPrompt: true },
      prompt: 'hello',
      approved: new Map(),
      decisions: undefined,
      continueFrom: undefined,
      startCheckpoint: undefined,
    });
    expect(store.getBranches).not.toHaveBeenCalled();
    expect(store.getLastTurn).not.toHaveBeenCalled();
    // Only a stored, signed-in run can answer approvals.
    expect(
      (await plan({ newSession: true, storesTurns: false })).interactive,
    ).toBe(false);
  });

  it('continues the head branch from its own checkpoint after the user switched branches', async () => {
    agent.getCheckpointId.mockResolvedValue('c-other-branch');
    const result = await plan();
    expect(result.branch).toEqual({
      restart: false,
      prompt: 'hello',
      storesPrompt: true,
      forkFrom: 'c3',
    });
    expect(result.startCheckpoint).toBe('c3');
    expect(agent.stream).not.toHaveBeenCalled();
  });

  it('forks an edit after an assistant turn from where the model had seen it', async () => {
    const result = await plan({ parentMessageId: 'a1', userMessage: 'edited' });
    expect(result.branch).toEqual({
      restart: false,
      prompt: 'edited',
      storesPrompt: true,
      parentId: 'a1',
      forkFrom: 'c2',
    });
    expect(result.startCheckpoint).toBe('c2');
  });

  it('regenerates the answer to the first message from the conversation start, without storing the prompt again', async () => {
    const result = await plan({ parentMessageId: 'u0', regenerate: true });
    expect(result.branch).toEqual({
      parentId: 'u0',
      forkFrom: 'c0',
      restart: true,
      prompt: 'first',
      storesPrompt: false,
    });
    expect(result.prompt).toBe('first');
  });

  it('turns approval answers into decisions and settles the paused turn', async () => {
    store.getLastTurn.mockResolvedValue({ sequence: 4, turn: pausedTurn() });
    agent.getPendingApprovals.mockResolvedValue([pending()]);
    const result = await plan({
      userMessage: '',
      resume: [{ approvalId: 'ap1', decision: 'approve' }],
      canApprove: true,
    });
    expect(result.branch).toBeUndefined();
    expect(result.decisions).toEqual([
      { approvalId: 'ap1', decision: 'approve' },
    ]);
    expect(result.approved).toEqual(new Map([['c1', 'ap1']]));
    expect(result.continueFrom?.sequence).toBe(4);
    expect(result.continueFrom?.turn.parts?.[0]).toEqual(
      expect.objectContaining({
        approval: expect.objectContaining({ state: 'approved' }),
      }),
    );
    expect(store.updateTurn).not.toHaveBeenCalled();
  });

  it('rejects the approvals a new message supersedes and records them as superseded', async () => {
    store.getLastTurn.mockResolvedValue({ sequence: 4, turn: pausedTurn() });
    agent.getPendingApprovals
      .mockResolvedValueOnce([pending()])
      .mockResolvedValueOnce([]);
    await plan();
    expect(agent.stream).toHaveBeenCalledWith(
      '',
      's1',
      false,
      [],
      expect.objectContaining({
        resume: [
          { approvalId: 'ap1', decision: 'reject', reason: 'superseded' },
        ],
      }),
    );
    expect(store.updateTurn).toHaveBeenCalledWith(
      'a',
      's1',
      owner,
      4,
      expect.objectContaining({
        parts: [
          expect.objectContaining({
            approval: expect.objectContaining({ state: 'superseded' }),
          }),
        ],
      }),
    );
  });
});
