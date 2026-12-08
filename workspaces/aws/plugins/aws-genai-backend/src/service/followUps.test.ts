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
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { mockServices } from '@backstage/backend-test-utils';
import { withFollowUps } from './followUps';
import { forFeatures } from './limits';

function streamOf(events: ChatEvent[]) {
  return new ReadableStream<ChatEvent>({
    start(controller) {
      events.forEach(event => controller.enqueue(event));
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<ChatEvent>) {
  const reader = stream.getReader();
  const events: ChatEvent[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return events;
    events.push(value);
  }
}

const answer: ChatEvent[] = [
  { type: 'ChunkEvent', token: 'Hello' },
  { type: 'DoneEvent', finishReason: 'stop', messageId: 'm' },
];

describe('withFollowUps', () => {
  const logger = mockServices.logger.mock();

  it('appends at most three trimmed, distinct suggestions after the answer', async () => {
    const generate = jest
      .fn()
      .mockResolvedValue([' A ', 'A', 'B', '', 'C', 'D']);
    const events = await collect(
      withFollowUps(streamOf(answer), { generate, logger }),
    );
    expect(events).toEqual([
      ...answer,
      { type: 'SuggestionsEvent', suggestions: ['A', 'B', 'C'] },
    ]);
    expect(generate).toHaveBeenCalledWith(
      'Hello',
      expect.objectContaining({ count: 3 }),
    );
  });

  it('adds nothing when the run did not stop normally or has no text', async () => {
    const generate = jest.fn().mockResolvedValue(['A']);
    const paused = await collect(
      withFollowUps(
        streamOf([
          { type: 'ChunkEvent', token: 'x' },
          { type: 'DoneEvent', finishReason: 'approval', messageId: 'm' },
        ]),
        { generate, logger },
      ),
    );
    const empty = await collect(
      withFollowUps(
        streamOf([{ type: 'DoneEvent', finishReason: 'stop', messageId: 'm' }]),
        { generate, logger },
      ),
    );
    expect(paused.some(e => e.type === 'SuggestionsEvent')).toBe(false);
    expect(empty).toHaveLength(1);
    expect(generate).not.toHaveBeenCalled();
  });

  it('swallows a failure and drops a call that outlasts the timeout', async () => {
    const failing = await collect(
      withFollowUps(streamOf(answer), {
        generate: jest.fn().mockRejectedValue(new Error('boom')),
        logger,
      }),
    );
    let signal: AbortSignal | undefined;
    const slow = await collect(
      withFollowUps(streamOf(answer), {
        generate: (_reply, options) => {
          signal = options.signal;
          return new Promise<string[]>(() => {});
        },
        logger,
        timeoutMs: 20,
      }),
    );
    expect(failing).toEqual(answer);
    expect(slow).toEqual(answer);
    expect(signal?.aborted).toBe(true);
    expect(logger.debug).toHaveBeenCalledTimes(2);
  });
});

describe('forFeatures', () => {
  it('shows suggestions only to a client that asked for them', () => {
    const event: ChatEvent = { type: 'SuggestionsEvent', suggestions: ['A'] };
    expect(forFeatures(event, new Set())).toBeUndefined();
    expect(forFeatures(event, new Set(['suggestions']))).toBe(event);
  });
});
