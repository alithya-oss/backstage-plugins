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
      metadata: { custom: { canBranch: true } },
    });
    expect(
      convertMessage({ id: 'u1', role: 'user', text: 'x', canBranch: false })
        .metadata,
    ).toEqual({ custom: { canBranch: false } });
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
  it('maps the approval of a tool call and a run waiting for it', () => {
    const past = new Date(Date.now() - 1000).toISOString();
    const future = new Date(Date.now() + 60_000).toISOString();
    const call = (id: string, approval: any) => ({
      id,
      name: 'run',
      input: '{}',
      approval: { id: `a-${id}`, requestedAt: 'then', ...approval },
    });
    const message = convertMessage({
      id: 'a1',
      role: 'assistant',
      text: '',
      status: { type: 'paused' },
      invocations: [
        call('open', { state: 'pending', expiresAt: future }),
        call('late', { state: 'pending', expiresAt: past }),
        call('yes', { state: 'approved' }),
        call('no', { state: 'rejected', reason: 'nope' }),
        call('later', { state: 'superseded' }),
        call('gone', { state: 'lost' }),
        call('timed', { state: 'expired' }),
      ],
      parts: ['open', 'late', 'yes', 'no', 'later', 'gone', 'timed'].map(
        id => ({
          type: 'tool-call' as const,
          id,
        }),
      ),
    });
    expect(message.status).toEqual({
      type: 'requires-action',
      reason: 'tool-calls',
    });
    expect(
      (message.content as any[]).map(part => [part.toolCallId, part.approval]),
    ).toEqual([
      ['open', { id: 'a-open' }],
      ['late', { id: 'a-late', resolution: 'expired' }],
      ['yes', { id: 'a-yes', approved: true }],
      ['no', { id: 'a-no', approved: false, reason: 'nope' }],
      ['later', { id: 'a-later', approved: false }],
      ['gone', { id: 'a-gone', resolution: 'cancelled' }],
      ['timed', { id: 'a-timed', resolution: 'expired' }],
    ]);
  });
  it('turns a source into a runtime source part, linked only when it has an address', () => {
    const message = convertMessage({
      id: 'a',
      role: 'assistant',
      text: 'see',
      parts: [
        {
          type: 'source',
          id: 'techdocs:/docs/a',
          kind: 'techdocs',
          title: 'A',
          url: '/docs/a',
          snippet: 'first',
        },
        {
          type: 'source',
          id: 'catalog:component:default/b',
          kind: 'catalog',
          title: 'b',
          entityRef: 'component:default/b',
        },
        { type: 'text', text: 'see' },
      ],
    });
    expect(message.content).toEqual([
      {
        type: 'source',
        sourceType: 'url',
        id: 'techdocs:/docs/a',
        url: '/docs/a',
        title: 'A',
        providerMetadata: {
          'aws-genai': { kind: 'techdocs', snippet: 'first' },
        },
      },
      {
        type: 'source',
        sourceType: 'document',
        id: 'catalog:component:default/b',
        title: 'b',
        mediaType: 'text/plain',
        providerMetadata: {
          'aws-genai': { kind: 'catalog', entityRef: 'component:default/b' },
        },
      },
      { type: 'text', text: 'see' },
    ]);
  });
});
