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

import { z } from 'zod';
import { EventSchema } from './events';

/**
 * The union as it stood before tool outcomes were added, so a test can assert
 * what a deployed client does with an event shape it does not know.
 */
const HistoricalEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ChunkEvent'), token: z.string() }),
  z.object({ type: z.literal('ResponseEvent'), sessionId: z.string() }),
  z.object({
    type: z.literal('ToolEvent'),
    name: z.string(),
    input: z.string(),
  }),
  z.object({ type: z.literal('ErrorEvent'), message: z.string() }),
]);

describe('EventSchema', () => {
  it('parses the four historical event shapes unchanged', () => {
    const historical = [
      { type: 'ChunkEvent', token: 'Hello' },
      { type: 'ResponseEvent', sessionId: 'session-1' },
      { type: 'ToolEvent', name: 'search-catalog', input: '{"term":"foo"}' },
      { type: 'ErrorEvent', message: 'boom' },
    ];

    for (const payload of historical) {
      expect(EventSchema.parse(payload)).toEqual(payload);
      // What a client that predates this change makes of the same payload.
      expect(HistoricalEventSchema.parse(payload)).toEqual(payload);
    }
  });

  it('parses a ToolEvent without an id, as a run that did not opt in emits it', () => {
    const withoutId = EventSchema.parse({
      type: 'ToolEvent',
      name: 'search-techdocs',
      input: '{"term":"bar"}',
    });

    expect(withoutId).toEqual({
      type: 'ToolEvent',
      name: 'search-techdocs',
      input: '{"term":"bar"}',
    });
    expect('id' in withoutId).toBe(false);
    expect(withoutId.type === 'ToolEvent' && withoutId.id).toBeUndefined();
  });

  it('parses a ToolEvent carrying an id and the matching ToolResultEvent', () => {
    const start = EventSchema.parse({
      type: 'ToolEvent',
      id: 'invocation-1',
      name: 'search-catalog',
      input: '{"term":"foo"}',
    });
    const success = EventSchema.parse({
      type: 'ToolResultEvent',
      id: 'invocation-1',
      output: '{"results":[]}',
      isError: false,
    });
    const failure = EventSchema.parse({
      type: 'ToolResultEvent',
      id: 'invocation-2',
      output: 'the index is unreachable',
      isError: true,
    });

    expect(start.type === 'ToolEvent' && start.id).toBe('invocation-1');
    expect(success).toEqual({
      type: 'ToolResultEvent',
      id: 'invocation-1',
      output: '{"results":[]}',
      isError: false,
    });
    expect(failure.type === 'ToolResultEvent' && failure.isError).toBe(true);
  });

  it('rejects a ToolResultEvent missing its id, output or failure flag', () => {
    expect(() =>
      EventSchema.parse({
        type: 'ToolResultEvent',
        output: 'x',
        isError: false,
      }),
    ).toThrow(z.ZodError);
    expect(() =>
      EventSchema.parse({ type: 'ToolResultEvent', id: 'i', isError: false }),
    ).toThrow(z.ZodError);
    expect(() =>
      EventSchema.parse({ type: 'ToolResultEvent', id: 'i', output: 'x' }),
    ).toThrow(z.ZodError);
  });

  it('throws on an unknown event type, which is why tool outcomes are opt-in', () => {
    // A client that predates this change does exactly this with a
    // ToolResultEvent, so the backend only emits one when the request opted in.
    expect(() =>
      HistoricalEventSchema.parse({
        type: 'ToolResultEvent',
        id: 'invocation-1',
        output: '{"results":[]}',
        isError: false,
      }),
    ).toThrow(z.ZodError);
    expect(() => EventSchema.parse({ type: 'CompleteEvent' })).toThrow(
      z.ZodError,
    );
  });

  it('parses reasoning and done events, and rejects an unknown finish reason', () => {
    const reasoning = {
      type: 'ReasoningEvent',
      token: 'Let me think',
      id: 'r1',
    };
    const done = { type: 'DoneEvent', finishReason: 'stop', messageId: 'm1' };
    expect(EventSchema.parse(reasoning)).toEqual(reasoning);
    expect(EventSchema.parse(done)).toEqual(done);
    expect(() =>
      EventSchema.parse({ ...done, finishReason: 'later' }),
    ).toThrow();
    // A client that predates these events throws on them, which is why they
    // are opt-in.
    expect(() => HistoricalEventSchema.parse(reasoning)).toThrow();
    expect(() => HistoricalEventSchema.parse(done)).toThrow();
  });
  it('parses an approval request, and a client that predates it throws on it', () => {
    const request = {
      type: 'ApprovalRequestEvent',
      approvalId: 'a1',
      toolCallId: 'c1',
      name: 'run',
      input: '{"x":1}',
      expiresAt: '2026-01-01T00:30:00.000Z',
    };
    expect(EventSchema.parse(request)).toEqual(request);
    expect(
      EventSchema.parse({ ...request, message: 'Run the template?' }),
    ).toMatchObject({ message: 'Run the template?' });
    expect(() =>
      EventSchema.parse({ ...request, expiresAt: undefined }),
    ).toThrow(z.ZodError);
    expect(() => HistoricalEventSchema.parse(request)).toThrow();
  });
  it('parses a source event, and a client that predates it throws on it', () => {
    const source = {
      type: 'SourceEvent',
      id: 'techdocs:/docs/default/component/a/',
      kind: 'techdocs',
      title: 'A',
    };
    expect(EventSchema.parse(source)).toEqual(source);
    expect(
      EventSchema.parse({
        ...source,
        url: '/docs/default/component/a/',
        entityRef: 'component:default/a',
        snippet: 'text',
        toolCallId: 'c1',
      }),
    ).toMatchObject({ toolCallId: 'c1', snippet: 'text' });
    expect(() => EventSchema.parse({ ...source, title: undefined })).toThrow(
      z.ZodError,
    );
    expect(() => HistoricalEventSchema.parse(source)).toThrow();
  });
});
