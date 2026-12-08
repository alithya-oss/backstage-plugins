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
import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import {
  ChatEvent,
  ChatSession,
  ConversationTurn,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { Agent } from '../agent/Agent';
import { SessionStore } from '../database';
import { DefaultAgentService } from './DefaultAgentService';

/**
 * The run behaviors of the `refactor-aws-genai-run-pipeline` change, written
 * against the service before its run method is split into steps.
 */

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

const answer = (): ChatEvent[] => [
  { type: 'ChunkEvent', token: 'Hello' },
  { type: 'DoneEvent', finishReason: 'stop', messageId: 'm1' },
];

const pausedTurn = (): ConversationTurn => {
  const call = {
    id: 'c1',
    name: 'run',
    input: '{}',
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
    parts: [{ type: 'tool-call', ...call }],
  };
};

const pending = (approvalId = 'a1') => ({
  approvalId,
  toolCallId: 'c1',
  name: 'run',
  action: 'scaffolder:run',
  input: '{}',
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  available: true,
});

describe('DefaultAgentService run', () => {
  const logger = mockServices.logger.mock();
  let agent: jest.Mocked<Agent>;
  let store: jest.Mocked<SessionStore>;
  let calls: string[];

  const makeService = (
    options: {
      maxToolOutputBytes?: number;
      sourceExtractors?: ConstructorParameters<typeof DefaultAgentService>[8];
    } = {},
  ) =>
    new DefaultAgentService(
      logger,
      userInfo,
      new Map([['a', agent]]),
      store,
      [],
      undefined,
      {
        maxToolOutputBytes: options.maxToolOutputBytes ?? 65_536,
        maxReasoningChars: 10_000,
      },
      undefined,
      options.sourceExtractors,
    );

  beforeEach(() => {
    calls = [];
    agent = {
      stream: jest.fn().mockImplementation(async () => events(answer())),
      getPendingApprovals: jest.fn().mockResolvedValue([]),
      getCheckpointId: jest.fn().mockResolvedValue(undefined),
      hasCheckpoint: jest.fn().mockResolvedValue(false),
      listTools: jest.fn().mockResolvedValue([]),
      hasFollowUps: jest.fn().mockReturnValue(true),
      suggestFollowUps: jest.fn().mockImplementation(async () => {
        calls.push('suggestFollowUps');
        return ['What else?'];
      }),
      getName: jest.fn().mockReturnValue('a'),
      getDescription: jest.fn().mockReturnValue('A'),
    } as unknown as jest.Mocked<Agent>;
    store = {
      getSession: jest.fn().mockResolvedValue({
        sessionId: 's1',
        principal: owner,
      } as ChatSession),
      createSession: jest.fn().mockResolvedValue({
        sessionId: 'new',
        principal: owner,
      } as ChatSession),
      getLastTurn: jest.fn().mockResolvedValue(undefined),
      getBranches: jest.fn().mockResolvedValue({ turns: [], headId: null }),
      updateTurn: jest.fn().mockResolvedValue(true),
      appendTurns: jest.fn().mockImplementation(async () => {
        calls.push('appendTurns');
      }),
    } as unknown as jest.Mocked<SessionStore>;
  });

  it('refuses a request that cannot apply to its conversation, without running or storing anything', async () => {
    const service = makeService();
    const refused = async (
      expected: Function,
      message: string,
      options: Partial<Parameters<DefaultAgentService['stream']>[1]>,
    ) => {
      await expect(
        service.stream(message, {
          agentName: 'a',
          credentials,
          ...options,
        } as Parameters<DefaultAgentService['stream']>[1]),
      ).rejects.toThrow(expected as any);
    };
    const approve = [{ approvalId: 'a1', decision: 'approve' as const }];

    await refused(InputError, '', { resume: approve });
    await refused(InputError, '', {
      sessionId: 's1',
      resume: approve,
      parentMessageId: 'm1',
    });
    await refused(InputError, '', {
      sessionId: 's1',
      resume: approve,
      messageIds: { user: 'u1' },
    });
    await refused(InputError, 'edit', { parentMessageId: 'm1' });
    await refused(InputError, '', { regenerate: true, parentMessageId: 'u1' });
    await refused(InputError, 'edit', {
      sessionId: 's1',
      parentMessageId: null,
      credentials: mockCredentials.service(),
    });

    store.getSession.mockResolvedValueOnce(undefined);
    await refused(NotFoundError, 'hi', { sessionId: 'someone-else' });

    store.getSession.mockResolvedValueOnce({
      sessionId: 's1',
      principal: owner,
      ended: new Date(),
    } as ChatSession);
    await refused(ConflictError, 'hi', { sessionId: 's1' });

    expect(agent.stream).not.toHaveBeenCalled();
    expect(store.appendTurns).not.toHaveBeenCalled();
    expect(store.updateTurn).not.toHaveBeenCalled();
  });

  it('takes a new run on a session after a completed run, a stopped run and a setup failure', async () => {
    const service = makeService();
    const run = () =>
      service.stream('hi', { agentName: 'a', sessionId: 's1', credentials });

    await drain(await run());
    await drain(await run());

    // A run the client stops: the agent's stream never ends on its own.
    agent.stream.mockResolvedValueOnce(
      new ReadableStream<ChatEvent>({
        start(controller) {
          controller.enqueue({ type: 'ChunkEvent', token: 'Partial' });
        },
      }),
    );
    const stopped = (await run()).getReader();
    expect((await stopped.read()).value).toEqual({
      type: 'ChunkEvent',
      token: 'Partial',
    });
    await expect(run()).rejects.toThrow(ConflictError);
    await stopped.cancel();
    await drain(await run());

    // A run refused after the session was reserved, before the agent starts.
    store.getLastTurn.mockResolvedValue({ sequence: 1, turn: pausedTurn() });
    agent.getPendingApprovals.mockResolvedValue([pending()]);
    agent.stream.mockImplementation(async () => events([]));
    await expect(run()).rejects.toThrow(/could not be cleared/);
    store.getLastTurn.mockResolvedValue(undefined);
    agent.getPendingApprovals.mockResolvedValue([]);
    agent.stream.mockImplementation(async () => events(answer()));
    await drain(await run());
  });

  it('refuses a new message with 409 when the pending approvals cannot be cleared, and never sends it', async () => {
    const service = makeService();
    store.getLastTurn.mockResolvedValue({ sequence: 1, turn: pausedTurn() });
    let round = 0;
    agent.getPendingApprovals.mockImplementation(async () => [
      pending(`a${++round}`),
    ]);
    agent.stream.mockImplementation(async () => events([]));

    await expect(
      service.stream('New message', {
        agentName: 'a',
        sessionId: 's1',
        credentials,
        canApprove: true,
      }),
    ).rejects.toThrow(ConflictError);

    expect(agent.stream.mock.calls.length).toBeGreaterThan(0);
    for (const [prompt, , , , options] of agent.stream.mock.calls) {
      expect(prompt).toBe('');
      expect(options).toEqual(
        expect.objectContaining({
          resume: [expect.objectContaining({ reason: 'superseded' })],
        }),
      );
    }
    expect(store.appendTurns).not.toHaveBeenCalled();
  });

  it('reads sources from the full tool output before the output is cut', async () => {
    const results = [
      { title: 'First', url: 'https://example.com/first' },
      { title: 'Second', url: 'https://example.com/second' },
    ];
    const output = JSON.stringify(results);
    const service = makeService({
      maxToolOutputBytes: 40,
      sourceExtractors: [
        {
          tools: ['lookup'],
          extract: ({ output: parsed }) =>
            (parsed as typeof results).map(r => ({ kind: 'web', ...r })),
        },
      ],
    });
    agent.stream.mockResolvedValue(
      events([
        { type: 'ToolEvent', id: 'c1', name: 'lookup', input: '{}' },
        { type: 'ToolResultEvent', id: 'c1', output, isError: false },
      ]),
    );

    const out = await drain(
      await service.stream('find', {
        agentName: 'a',
        sessionId: 's1',
        credentials,
      }),
    );

    const result = out.find(e => e.type === 'ToolResultEvent');
    expect(result).toBeDefined();
    expect((result as { output: string }).output).not.toBe(output);
    expect((result as { output: string }).output).not.toContain('second');
    expect(
      out
        .filter(e => e.type === 'SourceEvent')
        .map(e => (e as { url?: string }).url),
    ).toEqual(['https://example.com/first', 'https://example.com/second']);
  });

  it('generates follow-ups after the turns are stored, and never for a run that resumes after an approval', async () => {
    const service = makeService();
    const out = await drain(
      await service.stream('hi', {
        agentName: 'a',
        sessionId: 's1',
        credentials,
        suggestions: true,
      }),
    );
    expect(out).toContainEqual({
      type: 'SuggestionsEvent',
      suggestions: ['What else?'],
    });
    expect(calls).toEqual(['appendTurns', 'suggestFollowUps']);

    agent.suggestFollowUps.mockClear();
    store.getLastTurn.mockResolvedValue({ sequence: 1, turn: pausedTurn() });
    agent.getPendingApprovals.mockResolvedValue([pending()]);
    const resumed = await drain(
      await service.stream('', {
        agentName: 'a',
        sessionId: 's1',
        credentials,
        canApprove: true,
        suggestions: true,
        resume: [{ approvalId: 'a1', decision: 'approve' }],
      }),
    );
    expect(agent.suggestFollowUps).not.toHaveBeenCalled();
    expect(resumed.some(e => e.type === 'SuggestionsEvent')).toBe(false);
  });
});
