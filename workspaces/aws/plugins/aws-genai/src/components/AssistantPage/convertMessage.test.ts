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

import { convertMessage } from './convertMessage';
import type { AssistantTurn } from './assistantThreadTypes';

describe('convertMessage', () => {
  it('maps a user turn to a single text part', () => {
    expect(
      convertMessage({ id: 'u1', role: 'user', text: 'list my components' }),
    ).toEqual({
      role: 'user',
      id: 'u1',
      content: [{ type: 'text', text: 'list my components' }],
    });
  });

  it('maps a running turn, keyed invocations and their outcome', () => {
    const turn: AssistantTurn = {
      id: 'a1',
      role: 'assistant',
      text: 'Looking',
      status: { type: 'running' },
      invocations: [
        { id: 'i1', name: 'search-catalog', input: '{"term":"foo"}' },
        {
          id: 'i2',
          name: 'search-techdocs',
          input: 'not json',
          output: 'boom',
          isError: true,
        },
      ],
    };

    const message = convertMessage(turn);

    expect(message.status).toEqual({ type: 'running' });
    expect(message.content).toEqual([
      {
        type: 'tool-call',
        toolCallId: 'i1',
        toolName: 'search-catalog',
        args: { term: 'foo' },
        argsText: '{"term":"foo"}',
      },
      {
        type: 'tool-call',
        toolCallId: 'i2',
        toolName: 'search-techdocs',
        args: {},
        argsText: 'not json',
        result: 'boom',
        isError: true,
      },
      { type: 'text', text: 'Looking' },
    ]);
  });

  it('keeps the order of parts and drops empty reasoning or text', () => {
    const message = convertMessage({
      id: 'a2',
      role: 'assistant',
      text: 'Before\n\nAfter',
      status: { type: 'complete' },
      invocations: [{ id: 'i1', name: 'x', input: '{}', output: 'ok' }],
      parts: [
        { type: 'reasoning', text: 'thinking' },
        { type: 'text', text: 'Before' },
        { type: 'tool-call', id: 'i1' },
        { type: 'reasoning', text: '' },
        { type: 'text', text: 'After' },
      ],
    });
    expect(message.content).toEqual([
      { type: 'reasoning', text: 'thinking' },
      { type: 'text', text: 'Before' },
      {
        type: 'tool-call',
        toolCallId: 'i1',
        toolName: 'x',
        args: {},
        argsText: '{}',
        result: 'ok',
      },
      { type: 'text', text: 'After' },
    ]);
  });

  it('maps complete, error and cancelled to the runtime statuses', () => {
    const base = { id: 'a', role: 'assistant', text: 'x' } as const;

    expect(
      convertMessage({ ...base, status: { type: 'complete' } }).status,
    ).toEqual({ type: 'complete', reason: 'stop' });
    expect(
      convertMessage({ ...base, status: { type: 'cancelled' } }).status,
    ).toEqual({ type: 'incomplete', reason: 'cancelled' });
    expect(
      convertMessage({ ...base, status: { type: 'error', message: 'bad' } })
        .status,
    ).toEqual({ type: 'incomplete', reason: 'error', error: 'bad' });
  });
});
