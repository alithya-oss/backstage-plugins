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

import { FC, ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import type { AppendMessage } from '@assistant-ui/react';
import {
  getExternalStoreMessages,
  useExternalStoreRuntime,
} from '@assistant-ui/react';
import type {
  ChatContext,
  ChatEvent,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef, ChatServiceUnavailableError } from '../../api';
import { toAssistantTurns, useAssistantThread } from './useAssistantThread';

/** A stream the test drives event by event. */
function createStream() {
  const queue: ChatEvent[] = [];
  const waiters: Array<() => void> = [];
  let closed = false;
  let failure: unknown;
  const nudge = () => {
    while (waiters.length) (waiters.shift() as () => void)();
  };
  return {
    push(event: ChatEvent) {
      queue.push(event);
      nudge();
    },
    close() {
      closed = true;
      nudge();
    },
    fail(error: unknown) {
      failure = error;
      closed = true;
      nudge();
    },
    iterable: {
      async *[Symbol.asyncIterator]() {
        while (true) {
          while (queue.length) yield queue.shift() as ChatEvent;
          if (failure) throw failure;
          if (closed) return;
          await new Promise<void>(resolve => waiters.push(resolve));
        }
      },
    } as AsyncGenerator<ChatEvent>,
  };
}

function append(text: string): AppendMessage {
  return {
    role: 'user',
    content: [{ type: 'text', text }],
    parentId: null,
    sourceId: null,
    runConfig: undefined,
  } as unknown as AppendMessage;
}

function setup(
  chatStream: jest.Mock,
  options: {
    enabledActions?: string[];
    enabledSearchIndexes?: string[];
    context?: ChatContext;
  } = {},
) {
  const api = { chatStream };
  const wrapper: FC<{ children: ReactNode }> = ({ children }) => (
    <TestApiProvider apis={[[agentApiRef, api as any]]}>
      {children}
    </TestApiProvider>
  );
  return renderHook(
    () =>
      useAssistantThread({
        agentName: 'general',
        enabledActions: ['search-catalog'],
        enabledSearchIndexes: ['software-catalog'],
        ...options,
      }),
    { wrapper },
  );
}

const flush = () => act(async () => {});
/** The page turns from the first to `id`, as the runtime hands them back. */
function pathOf(
  thread: { adapter: { messageRepository?: { messages: readonly any[] } } },
  id: string,
) {
  const items = thread.adapter.messageRepository!.messages;
  const byId = new Map(items.map(item => [item.message.id, item]));
  const path: any[] = [];
  for (
    let item = byId.get(id);
    item;
    item = item.parentId ? byId.get(item.parentId) : undefined
  ) {
    path.unshift(getExternalStoreMessages(item.message)[0]);
  }
  return path;
}
/** Lets the batched fragments of one frame apply. */
const frame = () =>
  act(
    () =>
      new Promise<void>(resolve =>
        window.requestAnimationFrame(() => resolve()),
      ),
  );

describe('useAssistantThread', () => {
  it('appends a submitted prompt, starts a run with its scope, and rejects blank prompts', async () => {
    const stream = createStream();
    const chatStream = jest.fn().mockReturnValue(stream.iterable);
    const { result } = setup(chatStream);

    await act(async () => {
      await result.current.adapter.onNew(append('   '));
      await result.current.adapter.onNew(append(''));
    });
    expect(result.current.turns).toEqual([]);
    expect(chatStream).not.toHaveBeenCalled();

    let run: Promise<void>;
    await act(async () => {
      run = result.current.adapter.onNew(append(' list my components '));
    });
    expect(result.current.turns[0]).toMatchObject({
      role: 'user',
      text: 'list my components',
    });
    expect(chatStream).toHaveBeenCalledWith(
      {
        userMessage: 'list my components',
        sessionId: undefined,
        agentName: 'general',
        enabledActions: ['search-catalog'],
        enabledSearchIndexes: ['software-catalog'],
        toolResults: true,
        features: [
          'toolResults',
          'reasoning',
          'approvals',
          'sources',
          'suggestions',
          'done',
        ],
        messageIds: {
          user: result.current.turns[0].id,
          assistant: result.current.turns[1].id,
        },
      },
      expect.any(AbortSignal),
    );

    await act(async () => {
      stream.close();
      await run;
    });
  });

  it('sends the context with a run only when one is given', async () => {
    const context: ChatContext = {
      kind: 'entity',
      entityRef: 'component:default/payments',
    };
    const chatStream = jest.fn().mockImplementation(async function* none() {});
    const withContext = setup(chatStream, { context });
    await act(async () => {
      await withContext.result.current.adapter.onNew(append('who owns this?'));
    });
    expect(chatStream.mock.calls[0][0]).toMatchObject({ context });
    const without = setup(chatStream);
    await act(async () => {
      await without.result.current.adapter.onNew(append('hello'));
    });
    expect(chatStream.mock.calls[1][0]).not.toHaveProperty('context');
  });
  it('renders incrementally, shows tools before their outcome, then completes', async () => {
    const stream = createStream();
    const chatStream = jest.fn().mockReturnValue(stream.iterable);
    const { result } = setup(chatStream);

    let run: Promise<void>;
    await act(async () => {
      run = result.current.adapter.onNew(append('hi'));
    });
    expect(result.current.isRunning).toBe(true);

    await act(async () => {
      stream.push({ type: 'ResponseEvent', sessionId: 'session-1' });
      stream.push({ type: 'ReasoningEvent', token: 'Think' });
      stream.push({ type: 'ReasoningEvent', token: 'ing' });
      stream.push({ type: 'ChunkEvent', token: 'Hel' });
    });
    await flush();
    expect(result.current.sessionId).toBe('session-1');
    // Fragments wait for the next frame, then apply together.
    expect(result.current.turns[1].text).toBe('');
    await frame();
    expect(result.current.turns[1]).toMatchObject({
      text: 'Hel',
      parts: [
        { type: 'reasoning', text: 'Thinking' },
        { type: 'text', text: 'Hel' },
      ],
      status: { type: 'running' },
    });

    await act(async () => {
      stream.push({ type: 'ChunkEvent', token: 'lo' });
      stream.push({
        type: 'ToolEvent',
        id: 't1',
        name: 'search-catalog',
        input: '{"term":"x"}',
      });
    });
    await flush();
    // A tool call applies the buffered text first, so the order holds.
    expect(result.current.turns[1].text).toBe('Hello');
    expect(result.current.turns[1].invocations).toEqual([
      { id: 't1', name: 'search-catalog', input: '{"term":"x"}' },
    ]);

    await act(async () => {
      stream.push({
        type: 'ToolResultEvent',
        id: 't1',
        output: 'found',
        isError: false,
      });
    });
    await flush();
    expect(result.current.turns[1].invocations).toEqual([
      {
        id: 't1',
        name: 'search-catalog',
        input: '{"term":"x"}',
        output: 'found',
        isError: false,
      },
    ]);
    expect(result.current.turns[1].status).toEqual({ type: 'running' });

    await act(async () => {
      stream.push({ type: 'ChunkEvent', token: '\n\nFound it.' });
      stream.push({ type: 'DoneEvent', finishReason: 'stop', messageId: 'm' });
      stream.close();
      await run;
    });
    expect(result.current.turns[1].text).toBe('Hello\n\nFound it.');
    expect(result.current.turns[1].parts).toEqual([
      { type: 'reasoning', text: 'Thinking' },
      { type: 'text', text: 'Hello' },
      { type: 'tool-call', id: 't1' },
      { type: 'text', text: 'Found it.' },
    ]);
    expect(result.current.isRunning).toBe(false);
    expect(result.current.turns[1].status).toEqual({ type: 'complete' });
    expect(result.current.error).toBeUndefined();

    // The next run continues the session the first one reported.
    chatStream.mockReturnValue(createStream().iterable);
    act(() => {
      result.current.adapter.onNew(append('again'));
    });
    expect(chatStream.mock.calls[1][0].sessionId).toBe('session-1');
    act(() => result.current.startNewConversation());
  });

  it('marks a stream that ends without a done event as interrupted', async () => {
    const stream = createStream();
    stream.push({ type: 'ChunkEvent', token: 'Half an' });
    stream.close();
    const chatStream = jest.fn().mockReturnValue(stream.iterable);
    const { result } = setup(chatStream);
    await act(async () => {
      await result.current.adapter.onNew(append('hi'));
    });
    expect(result.current.turns[1]).toMatchObject({
      text: 'Half an',
      status: { type: 'error' },
    });
    expect(result.current.isRunning).toBe(false);
  });

  it('drops a submit while a run is active', async () => {
    const stream = createStream();
    const chatStream = jest.fn().mockReturnValue(stream.iterable);
    const { result } = setup(chatStream);

    let run: Promise<void>;
    await act(async () => {
      run = result.current.adapter.onNew(append('first'));
      await result.current.adapter.onNew(append('second'));
    });

    expect(chatStream).toHaveBeenCalledTimes(1);
    expect(result.current.turns.map(t => t.text)).toEqual(['first', '']);

    await act(async () => {
      stream.close();
      await run;
    });
  });

  it('cancels a run: aborts, keeps the partial turn as stopped, and survives the resync', async () => {
    const stream = createStream();
    const chatStream = jest.fn().mockReturnValue(stream.iterable);
    const { result } = setup(chatStream);

    await act(async () => {
      result.current.adapter.onNew(append('hi'));
    });
    await act(async () => {
      stream.push({ type: 'ChunkEvent', token: 'part' });
    });
    const staleList = result.current.turns;
    const signal = chatStream.mock.calls[0][1] as AbortSignal;

    await act(async () => {
      await result.current.adapter.onCancel!();
    });

    expect(signal.aborted).toBe(true);
    expect(result.current.isRunning).toBe(false);
    // The fragment still buffered when Stop was pressed is kept too.
    expect(result.current.turns[1]).toMatchObject({
      text: 'part',
      status: { type: 'cancelled' },
    });

    // The runtime hands back its stale list: the stopped turn stays stopped.
    act(() => result.current.adapter.setMessages!(staleList));
    expect(result.current.turns.map(t => t.status?.type)).toEqual([
      undefined,
      'cancelled',
    ]);

    // And the user can submit again.
    chatStream.mockReturnValue(createStream().iterable);
    await act(async () => {
      result.current.adapter.onNew(append('retry'));
    });
    expect(chatStream).toHaveBeenCalledTimes(2);
  });

  it('reports an agent failure as page state, dropping an empty assistant turn', async () => {
    const stream = createStream();
    stream.push({ type: 'ErrorEvent', message: 'model exploded' });
    const chatStream = jest.fn().mockReturnValue(stream.iterable);
    const { result } = setup(chatStream);

    await act(async () => {
      await result.current.adapter.onNew(append('hi'));
    });

    expect(result.current.error).toEqual({
      kind: 'agent',
      message: 'model exploded',
    });
    expect(result.current.isRunning).toBe(false);
    expect(result.current.turns.map(t => t.role)).toEqual(['user']);
    expect(JSON.stringify(result.current.turns)).not.toContain('exploded');
  });

  it('reports an unreachable backend distinctly', async () => {
    const chatStream = jest.fn().mockImplementation(async function* failing() {
      throw new ChatServiceUnavailableError('Failed to fetch');
    });
    const { result } = setup(chatStream);

    await act(async () => {
      await result.current.adapter.onNew(append('hi'));
    });

    expect(result.current.error).toEqual({
      kind: 'transport',
      message: 'The chat service is unavailable: Failed to fetch',
    });
    expect(result.current.isRunning).toBe(false);
  });

  it('keeps partial text marked interrupted when a run fails after output', async () => {
    const stream = createStream();
    stream.push({ type: 'ChunkEvent', token: 'The pay' });
    stream.push({ type: 'ErrorEvent', message: 'lost' });
    const chatStream = jest.fn().mockReturnValue(stream.iterable);
    const { result } = setup(chatStream);

    await act(async () => {
      await result.current.adapter.onNew(append('hi'));
    });

    expect(result.current.turns[1]).toMatchObject({
      text: 'The pay',
      status: { type: 'error', message: 'lost' },
    });
    expect(result.current.error?.kind).toBe('agent');
  });

  it('applies a stored conversation and continues its session', async () => {
    const chatStream = jest.fn().mockReturnValue(createStream().iterable);
    const { result } = setup(chatStream);

    act(() =>
      result.current.setConversation(
        toAssistantTurns([
          { role: 'user', content: 'q' },
          { role: 'assistant', content: 'a', interrupted: true },
          { role: 'user', content: 'q2' },
          {
            role: 'assistant',
            content: 'b',
            parts: [
              { type: 'reasoning', text: 'r' },
              { type: 'tool-call', id: 't1', name: 'x', input: '{}' },
              { type: 'text', text: 'b' },
            ],
          },
        ]),
        'stored-session',
      ),
    );
    expect(result.current.turns[1].status?.type).toBe('error');
    expect(result.current.turns[3]).toMatchObject({
      invocations: [{ id: 't1', name: 'x', input: '{}' }],
      parts: [
        { type: 'reasoning', text: 'r' },
        { type: 'tool-call', id: 't1' },
        { type: 'text', text: 'b' },
      ],
    });

    await act(async () => {
      result.current.adapter.onNew(append('next'));
    });
    expect(chatStream.mock.calls[0][0].sessionId).toBe('stored-session');
  });

  it('keeps a cited source in its place among the parts, once, and restores it from history', async () => {
    const stream = createStream();
    const chatStream = jest.fn().mockReturnValue(stream.iterable);
    const { result } = setup(chatStream);
    let run: Promise<void>;
    await act(async () => {
      run = result.current.adapter.onNew(append('docs?'));
    });
    const cited = {
      type: 'SourceEvent',
      id: 'techdocs:/docs/a',
      kind: 'techdocs',
      title: 'A',
      url: '/docs/a',
    } as const;
    await act(async () => {
      stream.push({ type: 'ToolEvent', id: 't1', name: 'x', input: '{}' });
      stream.push(cited);
      stream.push(cited);
      stream.push({ type: 'ChunkEvent', token: 'see A' });
      stream.push({ type: 'DoneEvent', finishReason: 'stop', messageId: 'm' });
      stream.close();
      await run;
    });
    await frame();
    const { type: _type, ...source } = cited;
    expect(result.current.turns[1].parts).toEqual([
      { type: 'tool-call', id: 't1' },
      { type: 'source', ...source },
      { type: 'text', text: 'see A' },
    ]);
    const [restored] = toAssistantTurns([
      {
        role: 'assistant',
        content: 'see A',
        parts: [
          { type: 'source', ...source },
          { type: 'text', text: 'see A' },
        ],
      },
    ]);
    expect(restored.parts?.[0]).toEqual({ type: 'source', ...source });
  });
  it('offers edit, regenerate and branch switching, and exactly the fixed handler set', () => {
    const chatStream = jest.fn();
    const { result } = setup(chatStream);
    const { adapter } = result.current;

    expect(Object.keys(adapter).sort()).toEqual(
      [
        'convertMessage',
        'isLoading',
        'isRunning',
        'messageRepository',
        'onCancel',
        'onEdit',
        'onNew',
        'onReload',
        'onRespondToToolApproval',
        'setMessages',
        'suggestions',
        'unstable_onBranchChange',
      ].sort(),
    );

    const runtime = renderHook(() => useExternalStoreRuntime(adapter));
    const capabilities = runtime.result.current.thread.getState().capabilities;
    expect(capabilities.edit).toBe(true);
    expect(capabilities.reload).toBe(true);
    expect(capabilities.switchToBranch).toBe(true);
  });
  describe('branching', () => {
    const done = (token: string): ChatEvent[] => [
      { type: 'ResponseEvent', sessionId: 's1' },
      { type: 'ChunkEvent', token },
      { type: 'DoneEvent', finishReason: 'stop', messageId: 'm' },
    ];
    function streamOf(events: ChatEvent[]) {
      const stream = createStream();
      events.forEach(e => stream.push(e));
      stream.close();
      return stream.iterable;
    }
    function setupBranching(chatStream: jest.Mock) {
      const api = {
        chatStream,
        getConversationBranches: jest.fn(),
        setConversationHead: jest.fn().mockResolvedValue(undefined),
      };
      const wrapper: FC<{ children: ReactNode }> = ({ children }) => (
        <TestApiProvider apis={[[agentApiRef, api as any]]}>
          {children}
        </TestApiProvider>
      );
      const hook = renderHook(
        () => useAssistantThread({ agentName: 'general' }),
        { wrapper },
      );
      return { ...hook, api };
    }
    const stored = () =>
      toAssistantTurns([
        {
          id: 'u1',
          parentId: null,
          role: 'user',
          content: 'q1',
          canBranch: true,
        },
        {
          id: 'a1',
          parentId: 'u1',
          role: 'assistant',
          content: 'a1',
          canBranch: true,
        },
        {
          id: 'u2',
          parentId: 'a1',
          role: 'user',
          content: 'q2',
          canBranch: true,
        },
        {
          id: 'a2',
          parentId: 'u2',
          role: 'assistant',
          content: 'a2',
          canBranch: true,
        },
        {
          id: 'a1b',
          parentId: 'u1',
          role: 'assistant',
          content: 'a1 again',
          canBranch: false,
        },
      ]);

    it('opens a stored conversation on its head, edits, regenerates and switches branches', async () => {
      const chatStream = jest
        .fn()
        .mockImplementationOnce(() => streamOf(done('edited answer')))
        .mockImplementationOnce(() => streamOf(done('another answer')))
        .mockImplementationOnce(() => streamOf(done('more')));
      const { result, api } = setupBranching(chatStream);
      act(() => result.current.setConversation(stored(), 's1', 'a2'));
      expect(result.current.turns.map(t => t.id)).toEqual([
        'u1',
        'a1',
        'u2',
        'a2',
      ]);
      expect(result.current.adapter.messageRepository!.messages).toHaveLength(
        5,
      );
      expect(result.current.adapter.messageRepository!.headId).toBe('a2');

      // Editing q2 sends it after a1, as a sibling of u2.
      await act(async () => {
        await result.current.adapter.onEdit!({
          ...append('q2 edited'),
          parentId: 'a1',
          sourceId: 'u2',
        } as AppendMessage);
      });
      expect(chatStream.mock.calls[0][0]).toMatchObject({
        userMessage: 'q2 edited',
        sessionId: 's1',
        parentMessageId: 'a1',
        messageIds: { user: expect.any(String), assistant: expect.any(String) },
      });
      expect(result.current.turns.map(t => t.text)).toEqual([
        'q1',
        'a1',
        'q2 edited',
        'edited answer',
      ]);
      const edited = result.current.turns[2];
      expect(edited.parentId).toBe('a1');
      expect(chatStream.mock.calls[0][0].messageIds.user).toBe(edited.id);

      // Regenerating the first answer runs again from q1.
      await act(async () => {
        await result.current.adapter.onReload!('u1', {} as any);
      });
      expect(chatStream.mock.calls[1][0]).toMatchObject({
        userMessage: '',
        parentMessageId: 'u1',
        regenerate: true,
        messageIds: { assistant: expect.any(String) },
      });
      expect(result.current.turns.map(t => t.text)).toEqual([
        'q1',
        'another answer',
      ]);

      // The runtime switches back to the a2 branch: every turn is kept and the
      // backend is told.
      const branchA2 = pathOf(result.current, 'a2');
      act(() => {
        result.current.adapter.setMessages!(branchA2);
        result.current.adapter.unstable_onBranchChange!({
          headId: 'a2',
          visibleMessageIds: branchA2.map(t => t.id),
        });
      });
      expect(result.current.turns.map(t => t.id)).toEqual([
        'u1',
        'a1',
        'u2',
        'a2',
      ]);
      // Five stored, the edit and its answer, the regenerated answer.
      expect(result.current.adapter.messageRepository!.messages).toHaveLength(
        8,
      );
      expect(api.setConversationHead).toHaveBeenCalledWith(
        'general',
        's1',
        'a2',
      );
      // A message after the saved head needs no parent.
      await act(async () => {
        await result.current.adapter.onNew(append('more'));
      });
      expect(chatStream.mock.calls[2][0]).not.toHaveProperty('parentMessageId');
      expect(result.current.turns[4].parentId).toBe('a2');
    });

    it('keeps an unstored turn out of the branch the next message follows', async () => {
      const chatStream = jest
        .fn()
        .mockImplementationOnce(() =>
          streamOf([{ type: 'ErrorEvent', message: 'down' }]),
        )
        .mockImplementationOnce(() => streamOf(done('ok')));
      const { result } = setupBranching(chatStream);
      act(() => result.current.setConversation(stored(), 's1', 'a2'));
      await act(async () => {
        await result.current.adapter.onNew(append('lost'));
      });
      expect(result.current.turns.map(t => t.text)).toEqual([
        'q1',
        'a1',
        'q2',
        'a2',
        'lost',
      ]);
      expect(result.current.turns[4]).toMatchObject({ local: true });
      await act(async () => {
        await result.current.adapter.onNew(append('again'));
      });
      // The backend's head is still a2: no parent is named.
      expect(chatStream.mock.calls[1][0]).not.toHaveProperty('parentMessageId');
      expect(result.current.turns.map(t => t.text)).toEqual([
        'q1',
        'a1',
        'q2',
        'a2',
        'again',
        'ok',
      ]);
      // Nothing regenerates from a turn the backend never stored.
      const lost = result.current.adapter.messageRepository!.messages.find(
        m =>
          m.message.content[0]?.type === 'text' &&
          (m.message.content[0] as { text: string }).text === 'lost',
      )!;
      await act(async () => {
        await result.current.adapter.onReload!(lost.message.id, {} as any);
      });
      expect(chatStream).toHaveBeenCalledTimes(2);
    });
  });
  describe('approval', () => {
    const request = (id: string, call: string): ChatEvent => ({
      type: 'ApprovalRequestEvent',
      approvalId: id,
      toolCallId: call,
      name: 'run',
      input: '{}',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    async function pause() {
      const first = createStream();
      const second = createStream();
      const chatStream = jest
        .fn()
        .mockReturnValueOnce(first.iterable)
        .mockReturnValueOnce(second.iterable);
      const hook = setup(chatStream);
      await act(async () => {
        hook.result.current.adapter.onNew(append('go'));
      });
      await act(async () => {
        first.push({ type: 'ResponseEvent', sessionId: 's1' });
        first.push({ type: 'ToolEvent', id: 'c1', name: 'run', input: '{}' });
        first.push({ type: 'ToolEvent', id: 'c2', name: 'run', input: '{}' });
        first.push(request('a1', 'c1'));
        first.push(request('a2', 'c2'));
        first.push({
          type: 'DoneEvent',
          finishReason: 'approval',
          messageId: 'm',
        });
        first.close();
      });
      await flush();
      return { ...hook, chatStream, second };
    }

    it('pauses on a request, continues the same turn once every call is answered, and denies on stop', async () => {
      const { result, chatStream, second } = await pause();
      expect(result.current.turns).toHaveLength(2);
      expect(result.current.turns[1]).toMatchObject({
        status: { type: 'paused' },
        invocations: [
          { id: 'c1', approval: { id: 'a1', state: 'pending' } },
          { id: 'c2', approval: { id: 'a2', state: 'pending' } },
        ],
      });
      // A paused run counts as running, so Stop stays available.
      expect(result.current.adapter.isRunning).toBe(true);
      expect(result.current.isRunning).toBe(false);
      await act(async () => {
        await result.current.adapter.onRespondToToolApproval!({
          approvalId: 'a1',
          approved: true,
        });
      });
      expect(chatStream).toHaveBeenCalledTimes(1);
      expect(result.current.turns[1].invocations![0].approval?.state).toBe(
        'approved',
      );
      await act(async () => {
        result.current.adapter.onRespondToToolApproval!({
          approvalId: 'a2',
          approved: false,
          reason: 'no',
        });
      });
      expect(chatStream).toHaveBeenCalledTimes(2);
      expect(chatStream.mock.calls[1][0]).toMatchObject({
        userMessage: '',
        sessionId: 's1',
        resume: {
          approvals: [
            { approvalId: 'a1', decision: 'approve' },
            { approvalId: 'a2', decision: 'reject', reason: 'no' },
          ],
        },
      });
      expect(result.current.turns[1].status?.type).toBe('running');
      await act(async () => {
        second.push({ type: 'ResponseEvent', sessionId: 's1' });
        second.push({
          type: 'ToolResultEvent',
          id: 'c1',
          output: 'ran',
          isError: false,
        });
        second.push({ type: 'ChunkEvent', token: 'Done.' });
        second.push({
          type: 'DoneEvent',
          finishReason: 'stop',
          messageId: 'm',
        });
        second.close();
      });
      await frame();
      await flush();
      expect(result.current.turns).toHaveLength(2);
      expect(result.current.turns[1]).toMatchObject({
        status: { type: 'complete' },
        invocations: [{ id: 'c1', output: 'ran' }, { id: 'c2' }],
        parts: [
          { type: 'tool-call', id: 'c1' },
          { type: 'tool-call', id: 'c2' },
          { type: 'text', text: 'Done.' },
        ],
      });
    });

    it('rejects every pending call when stopped while paused, and marks failed answers as lost', async () => {
      const { result, chatStream, second } = await pause();
      await act(async () => {
        result.current.adapter.onCancel!();
      });
      expect(chatStream.mock.calls[1][0].resume.approvals).toEqual([
        { approvalId: 'a1', decision: 'reject' },
        { approvalId: 'a2', decision: 'reject' },
      ]);
      await act(async () => {
        second.fail(new Error('There is no pending approval'));
      });
      await flush();
      expect(result.current.turns[1].status?.type).toBe('error');
      expect(
        result.current.turns[1].invocations!.map(i => i.approval?.state),
      ).toEqual(['lost', 'lost']);
      expect(result.current.error?.message).toMatch(/no pending approval/);
    });

    it('sends an approval that ran out as a rejection with the answers', async () => {
      const stored = toAssistantTurns([
        { role: 'user', content: 'go' },
        {
          role: 'assistant',
          content: '',
          parts: [
            {
              type: 'tool-call',
              id: 'c1',
              name: 'run',
              input: '{}',
              approval: {
                id: 'a1',
                state: 'pending',
                requestedAt: 'then',
                expiresAt: new Date(Date.now() - 1000).toISOString(),
              },
            },
            {
              type: 'tool-call',
              id: 'c2',
              name: 'run',
              input: '{}',
              approval: {
                id: 'a2',
                state: 'pending',
                requestedAt: 'then',
                expiresAt: new Date(Date.now() + 60_000).toISOString(),
              },
            },
          ],
        },
      ]);
      expect(stored[1].status).toEqual({ type: 'paused' });
      const chatStream = jest.fn().mockReturnValue(createStream().iterable);
      const { result } = setup(chatStream);
      act(() => result.current.setConversation(stored, 's1'));
      await act(async () => {
        result.current.adapter.onRespondToToolApproval!({
          approvalId: 'a2',
          approved: true,
        });
      });
      expect(chatStream.mock.calls[0][0].resume.approvals).toEqual([
        { approvalId: 'a2', decision: 'approve' },
        { approvalId: 'a1', decision: 'reject', reason: 'expired' },
      ]);
    });
  });
});
