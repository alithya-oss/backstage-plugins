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
const answer = () =>
  new ReadableStream<ChatEvent>({
    start(controller) {
      controller.enqueue({ type: 'ResponseEvent', sessionId: 's1' });
      controller.enqueue({ type: 'ChunkEvent', token: 'Answer.' });
      controller.enqueue({
        type: 'DoneEvent',
        finishReason: 'stop',
        messageId: 'm',
      });
      controller.close();
    },
  });
async function drain(stream: ReadableStream<ChatEvent>) {
  const reader = stream.getReader();
  while (!(await reader.read()).done);
}
/** q1 → a1 → q2 → a2, with a regenerated a1b next to a1; the head is a2. */
const tree = (): ConversationTurn[] => [
  { id: 'u1', parentId: null, role: 'user', content: 'q1' },
  {
    id: 'a1',
    parentId: 'u1',
    role: 'assistant',
    content: 'a1',
    checkpointId: 'c1',
  },
  {
    id: 'u2',
    parentId: 'a1',
    role: 'user',
    content: 'q2',
    checkpointId: 'c1b',
  },
  {
    id: 'a2',
    parentId: 'u2',
    role: 'assistant',
    content: 'a2',
    checkpointId: 'c2',
  },
  {
    id: 'a1b',
    parentId: 'u1',
    role: 'assistant',
    content: 'a1b',
    checkpointId: 'gone',
  },
];

describe('DefaultAgentService branching', () => {
  let agent: jest.Mocked<Agent>;
  let store: jest.Mocked<SessionStore>;
  let service: DefaultAgentService;
  beforeEach(() => {
    agent = {
      stream: jest.fn().mockImplementation(async () => answer()),
      getPendingApprovals: jest.fn().mockResolvedValue([]),
      canBranch: jest.fn().mockReturnValue(true),
      getCheckpointId: jest
        .fn()
        .mockImplementation(async (_s: string, position: string) =>
          position === 'first' ? 'c0' : 'latest',
        ),
      hasCheckpoint: jest
        .fn()
        .mockImplementation(async (_s: string, id: string) => id !== 'gone'),
      hasFollowUps: jest.fn().mockReturnValue(false),
      getName: jest.fn().mockReturnValue('testAgent'),
      getDescription: jest.fn().mockReturnValue('Test Agent'),
    } as unknown as jest.Mocked<Agent>;
    store = {
      getSession: jest.fn().mockResolvedValue({
        sessionId: 's1',
        principal: owner,
      } as ChatSession),
      getBranches: jest
        .fn()
        .mockResolvedValue({ sessionId: 's1', headId: 'a2', turns: tree() }),
      getLastTurn: jest
        .fn()
        .mockResolvedValue({ sequence: 3, turn: tree()[3] }),
      appendTurns: jest.fn().mockResolvedValue(undefined),
      updateTurn: jest.fn().mockResolvedValue(true),
      setHead: jest.fn().mockResolvedValue(true),
    } as unknown as jest.Mocked<SessionStore>;
    service = new DefaultAgentService(
      mockServices.logger.mock(),
      userInfo,
      new Map([['testAgent', agent]]),
      store,
    );
  });
  const run = (message: string, options: Record<string, unknown>) =>
    service.stream(message, {
      agentName: 'testAgent',
      sessionId: 's1',
      credentials,
      ...options,
    });

  it('edits a message by forking from where it started and storing a sibling', async () => {
    await drain(
      await run('q2 edited', {
        parentMessageId: 'a1',
        messageIds: { user: 'u2b', assistant: 'a2b' },
      }),
    );
    expect(agent.stream).toHaveBeenCalledWith(
      'q2 edited',
      's1',
      false,
      expect.any(Array),
      expect.objectContaining({ checkpointId: 'c1b' }),
    );
    expect(store.appendTurns).toHaveBeenCalledWith(
      'testAgent',
      's1',
      owner,
      [
        expect.objectContaining({
          id: 'u2b',
          role: 'user',
          content: 'q2 edited',
          checkpointId: 'c1b',
        }),
        expect.objectContaining({
          id: 'a2b',
          role: 'assistant',
          checkpointId: 'latest',
        }),
      ],
      { parentId: 'a1' },
    );

    // Editing the first message starts again before any message.
    await drain(await run('q1 edited', { parentMessageId: null }));
    expect(agent.stream).toHaveBeenLastCalledWith(
      'q1 edited',
      's1',
      true,
      expect.any(Array),
      expect.objectContaining({ checkpointId: 'c0' }),
    );
    expect(store.appendTurns).toHaveBeenLastCalledWith(
      'testAgent',
      's1',
      owner,
      expect.any(Array),
      { parentId: null },
    );
  });

  it('regenerates an answer from the user turn and stores only the new answer', async () => {
    await drain(
      await run('', {
        parentMessageId: 'u1',
        regenerate: true,
        messageIds: { assistant: 'a1c' },
      }),
    );
    expect(agent.stream).toHaveBeenCalledWith(
      'q1',
      's1',
      true,
      expect.any(Array),
      expect.objectContaining({ checkpointId: 'c0' }),
    );
    expect(store.appendTurns).toHaveBeenCalledWith(
      'testAgent',
      's1',
      owner,
      [
        expect.objectContaining({
          id: 'a1c',
          role: 'assistant',
          content: 'Answer.',
        }),
      ],
      { parentId: 'u1' },
    );
  });

  it('continues the branch the user switched to from its own checkpoint', async () => {
    store.getLastTurn.mockResolvedValue({ sequence: 4, turn: tree()[1] });
    await drain(await run('more', {}));
    expect(agent.stream).toHaveBeenCalledWith(
      'more',
      's1',
      false,
      expect.any(Array),
      expect.objectContaining({ checkpointId: 'c1' }),
    );
    // On the branch the agent last ran, nothing is forked.
    store.getLastTurn.mockResolvedValue({
      sequence: 3,
      turn: { ...tree()[3], checkpointId: 'latest' },
    });
    await drain(await run('more', {}));
    expect(agent.stream.mock.calls[1][4]).not.toHaveProperty('checkpointId');
  });

  it('refuses a branch that cannot start where it was asked', async () => {
    await expect(run('x', { parentMessageId: 'u2' })).rejects.toThrow(
      InputError,
    );
    await expect(run('x', { parentMessageId: 'nope' })).rejects.toThrow(
      InputError,
    );
    await expect(
      run('', { parentMessageId: 'a1', regenerate: true }),
    ).rejects.toThrow(InputError);
    await expect(
      run('x', { parentMessageId: 'a1', messageIds: { user: 'u1' } }),
    ).rejects.toThrow(InputError);
    // a1b's checkpoint is gone and no user turn followed it.
    await expect(run('x', { parentMessageId: 'a1b' })).rejects.toThrow(
      ConflictError,
    );
    agent.canBranch.mockReturnValue(false);
    agent.hasCheckpoint.mockResolvedValue(false);
    agent.getCheckpointId.mockResolvedValue(undefined);
    await expect(
      run('', { parentMessageId: 'u1', regenerate: true }),
    ).rejects.toThrow(ConflictError);
    await expect(run('x', { parentMessageId: null })).rejects.toThrow(
      ConflictError,
    );
    expect(agent.stream).not.toHaveBeenCalled();
    // The conversation is free for the next run.
    agent.canBranch.mockReturnValue(true);
    await expect(run('x', {})).resolves.toBeDefined();
  });

  it('lists every branch with where one can start, and moves the head', async () => {
    const branches = await service.getConversationBranches({
      agentName: 'testAgent',
      sessionId: 's1',
      credentials,
    });
    expect(branches!.headId).toBe('a2');
    expect(branches!.turns.map(t => [t.id, t.canBranch])).toEqual([
      ['u1', true],
      ['a1', true],
      ['u2', true],
      ['a2', true],
      ['a1b', true],
    ]);
    agent.hasCheckpoint.mockResolvedValue(false);
    const lost = await service.getConversationBranches({
      agentName: 'testAgent',
      sessionId: 's1',
      credentials,
    });
    expect(lost!.turns.every(t => t.canBranch === false)).toBe(true);

    await service.setConversationHead({
      agentName: 'testAgent',
      sessionId: 's1',
      messageId: 'a1',
      credentials,
    });
    expect(store.setHead).toHaveBeenCalledWith('testAgent', 's1', owner, 'a1');
    store.setHead.mockResolvedValue(false);
    await expect(
      service.setConversationHead({
        agentName: 'testAgent',
        sessionId: 's1',
        messageId: 'gone',
        credentials,
      }),
    ).rejects.toThrow(/not found/);
  });
});
