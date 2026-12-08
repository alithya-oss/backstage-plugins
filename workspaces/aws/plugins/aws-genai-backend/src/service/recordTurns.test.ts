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
  ChatEvent,
  ConversationTurn,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { recordTurns } from './recordTurns';

function source(events: ChatEvent[], then?: () => never) {
  let i = 0;
  return new ReadableStream<ChatEvent>({
    pull(controller) {
      if (i < events.length) {
        controller.enqueue(events[i++]);
      } else if (then) {
        then();
      } else {
        controller.close();
      }
    },
  });
}

async function drain(stream: ReadableStream<ChatEvent>) {
  const out: ChatEvent[] = [];
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      out.push(value);
    }
  } catch (e) {
    return { out, error: e };
  }
  return { out };
}

describe('recordTurns', () => {
  const chunk = (token: string): ChatEvent => ({ type: 'ChunkEvent', token });

  it('stores prompt and reply with invocations for a completed run', async () => {
    const persist = jest.fn().mockResolvedValue(undefined);
    const events: ChatEvent[] = [
      { type: 'ToolEvent', name: 'search', input: '{}', id: 't1' },
      { type: 'ToolResultEvent', id: 't1', output: 'found', isError: false },
      chunk('Hel'),
      chunk('lo'),
      { type: 'ResponseEvent', sessionId: 's' },
    ];
    const { out } = await drain(
      recordTurns(source(events), 'hi', persist, jest.fn()),
    );

    expect(out).toEqual(events);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledWith([
      { role: 'user', content: 'hi' },
      {
        role: 'assistant',
        content: 'Hello',
        toolInvocations: [
          {
            id: 't1',
            name: 'search',
            input: '{}',
            output: 'found',
            isError: false,
          },
        ],
        parts: [
          {
            type: 'tool-call',
            id: 't1',
            name: 'search',
            input: '{}',
            output: 'found',
            isError: false,
          },
          { type: 'text', text: 'Hello' },
        ],
      },
    ] as ConversationTurn[]);
  });

  it('keeps reasoning, text and tools in run order and caps reasoning', async () => {
    const persist = jest.fn().mockResolvedValue(undefined);
    await drain(
      recordTurns(
        source([
          { type: 'ReasoningEvent', token: 'abcd' },
          { type: 'ReasoningEvent', token: 'efgh' },
          chunk('Looking.'),
          { type: 'ToolEvent', name: 't', input: '{}', id: 'c1' },
          { type: 'ReasoningEvent', token: 'more' },
          chunk('\n\nDone.'),
          { type: 'DoneEvent', finishReason: 'stop', messageId: 'm' },
        ]),
        'p',
        persist,
        jest.fn(),
        { maxReasoningChars: 6 },
      ),
    );
    const assistant = persist.mock.calls[0][0][1];
    expect(assistant.content).toBe('Looking.\n\nDone.');
    expect(assistant.parts).toEqual([
      { type: 'reasoning', text: 'abcdef' },
      { type: 'text', text: 'Looking.' },
      { type: 'tool-call', id: 'c1', name: 't', input: '{}' },
      { type: 'text', text: 'Done.' },
    ]);
  });

  it('gives an invocation an id when the run did not opt into tool results', async () => {
    const persist = jest.fn().mockResolvedValue(undefined);
    await drain(
      recordTurns(
        source([{ type: 'ToolEvent', name: 'a', input: '1' }, chunk('x')]),
        'p',
        persist,
        jest.fn(),
      ),
    );
    expect(persist.mock.calls[0][0][1].toolInvocations).toEqual([
      { id: 'tool-1', name: 'a', input: '1' },
    ]);
  });

  it('stores nothing for a run cancelled before any text', async () => {
    const persist = jest.fn();
    const stream = recordTurns(source([]), 'p', persist, jest.fn());
    await stream.cancel();
    expect(persist).not.toHaveBeenCalled();
  });

  it('stores nothing for a run that failed before any text', async () => {
    const persist = jest.fn();
    await drain(
      recordTurns(
        source([{ type: 'ErrorEvent', message: 'x' }]),
        'p',
        persist,
        jest.fn(),
      ),
    );
    expect(persist).not.toHaveBeenCalled();
  });

  it('marks a reply interrupted when the run fails after some text', async () => {
    const persist = jest.fn().mockResolvedValue(undefined);
    await drain(
      recordTurns(
        source([chunk('par'), { type: 'ErrorEvent', message: 'boom' }]),
        'p',
        persist,
        jest.fn(),
      ),
    );
    expect(persist.mock.calls[0][0][1]).toMatchObject({
      content: 'par',
      interrupted: true,
    });
  });

  it('marks a reply interrupted when the stream throws after some text', async () => {
    const persist = jest.fn().mockResolvedValue(undefined);
    const { error } = await drain(
      recordTurns(
        source([chunk('par')], () => {
          throw new Error('broken');
        }),
        'p',
        persist,
        jest.fn(),
      ),
    );
    expect((error as Error).message).toBe('broken');
    expect(persist.mock.calls[0][0][1].interrupted).toBe(true);
  });

  it('marks a reply interrupted when the consumer cancels after some text', async () => {
    const persist = jest.fn().mockResolvedValue(undefined);
    const stream = recordTurns(
      source([chunk('par'), chunk('tial')]),
      'p',
      persist,
      jest.fn(),
    );
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();
    expect(persist.mock.calls[0][0][1]).toMatchObject({
      content: 'par',
      interrupted: true,
    });
  });

  it('still delivers the whole reply when storing fails', async () => {
    const persist = jest.fn().mockRejectedValue(new Error('db down'));
    const onError = jest.fn();
    const events: ChatEvent[] = [
      chunk('all'),
      { type: 'ResponseEvent', sessionId: 's' },
    ];
    const { out, error } = await drain(
      recordTurns(source(events), 'p', persist, onError),
    );
    expect(error).toBeUndefined();
    expect(out).toEqual(events);
    expect(onError).toHaveBeenCalledTimes(1);
  });
  it('stores a run that paused for approval without any text, then continues it in place', async () => {
    const persist = jest.fn().mockResolvedValue(undefined);
    const now = () => new Date('2026-01-01T00:00:00.000Z');
    await drain(
      recordTurns(
        source([
          { type: 'ToolEvent', name: 'run', input: '{}', id: 't1' },
          {
            type: 'ApprovalRequestEvent',
            approvalId: 'a1',
            toolCallId: 't1',
            name: 'run',
            input: '{}',
            expiresAt: '2026-01-01T00:30:00.000Z',
          },
          { type: 'DoneEvent', finishReason: 'approval', messageId: 'm' },
        ]),
        'go',
        persist,
        jest.fn(),
        { now },
      ),
    );
    const approval = {
      id: 'a1',
      state: 'pending',
      requestedAt: '2026-01-01T00:00:00.000Z',
      expiresAt: '2026-01-01T00:30:00.000Z',
    };
    expect(persist).toHaveBeenCalledWith([
      { role: 'user', content: 'go' },
      {
        role: 'assistant',
        content: '',
        toolInvocations: [expect.objectContaining({ id: 't1', approval })],
        parts: [expect.objectContaining({ type: 'tool-call', approval })],
      },
    ]);
    const stored = persist.mock.calls[0][0][1] as ConversationTurn;
    const resumed = jest.fn().mockResolvedValue(undefined);
    await drain(
      recordTurns(
        source([
          { type: 'ToolResultEvent', id: 't1', output: 'ran', isError: false },
          chunk('Done.'),
        ]),
        '',
        resumed,
        jest.fn(),
        {
          continueFrom: {
            ...stored,
            parts: [{ type: 'text', text: 'Going.' }, ...stored.parts!],
            content: 'Going.',
          },
        },
      ),
    );
    expect(resumed).toHaveBeenCalledTimes(1);
    const [turns] = resumed.mock.calls[0];
    expect(turns).toHaveLength(1);
    expect(turns[0].content).toBe('Going.\n\nDone.');
    expect(turns[0].parts).toEqual([
      { type: 'text', text: 'Going.' },
      expect.objectContaining({ type: 'tool-call', output: 'ran', approval }),
      { type: 'text', text: 'Done.' },
    ]);
    expect(turns[0].toolInvocations[0]).toEqual(
      expect.objectContaining({ id: 't1', output: 'ran', isError: false }),
    );
  });
  it('stores the sources of a run in order among its parts, once each', async () => {
    const persist = jest.fn().mockResolvedValue(undefined);
    const cited = {
      type: 'SourceEvent',
      id: 'web:a',
      kind: 'web',
      title: 'A',
      url: 'https://example.com/a',
      toolCallId: 't1',
    } as const;
    const events: ChatEvent[] = [
      { type: 'ToolEvent', name: 'search', input: '{}', id: 't1' },
      { type: 'ToolResultEvent', id: 't1', output: 'found', isError: false },
      cited,
      cited,
      chunk('Hello'),
    ];
    await drain(recordTurns(source(events), 'hi', persist, jest.fn()));
    const [turns] = persist.mock.calls[0];
    expect(turns[1].parts.map((part: { type: string }) => part.type)).toEqual([
      'tool-call',
      'source',
      'text',
    ]);
    expect(turns[1].parts[1]).toEqual({
      type: 'source',
      id: 'web:a',
      kind: 'web',
      title: 'A',
      url: 'https://example.com/a',
      toolCallId: 't1',
    });
  });
});
