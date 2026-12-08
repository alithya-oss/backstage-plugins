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
import { LoggerService } from '@backstage/backend-plugin-api';

/** Longest the follow-up call may take before it is dropped. */
export const FOLLOW_UPS_TIMEOUT_MS = 5000;
/** Most follow-ups sent after an answer. */
export const MAX_FOLLOW_UPS = 3;

/**
 * Passes a run's events through and, once the run ended with a `stop`,
 * appends a `SuggestionsEvent` before the stream closes.
 *
 * `generate` runs only after the answer is complete, so it never delays the
 * answer, and it is given {@link FOLLOW_UPS_TIMEOUT_MS} at most. A failure or
 * a timeout is logged at debug level and swallowed: the stream just closes
 * without suggestions.
 */
export function withFollowUps(
  source: ReadableStream<ChatEvent>,
  options: {
    generate: (
      reply: string,
      options: { count: number; signal: AbortSignal },
    ) => Promise<string[]>;
    logger: LoggerService;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): ReadableStream<ChatEvent> {
  const {
    generate,
    logger,
    signal,
    timeoutMs = FOLLOW_UPS_TIMEOUT_MS,
  } = options;
  const reader = source.getReader();
  let reply = '';
  let stopped = false;
  let finished = false;

  const suggest = async (): Promise<ChatEvent | undefined> => {
    if (!stopped || !reply.trim() || signal?.aborted) {
      return undefined;
    }
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const aborted = new Promise<never>((_, reject) =>
        controller.signal.addEventListener('abort', () =>
          reject(new Error('timed out or cancelled')),
        ),
      );
      const proposed = await Promise.race([
        generate(reply, {
          count: MAX_FOLLOW_UPS,
          signal: controller.signal,
        }),
        aborted,
      ]);
      const suggestions = [
        ...new Set(
          proposed
            .map(s => s.trim())
            .filter(s => s.length > 0 && s.length <= 200),
        ),
      ].slice(0, MAX_FOLLOW_UPS);
      return suggestions.length > 0
        ? { type: 'SuggestionsEvent', suggestions }
        : undefined;
    } catch (error) {
      logger.debug(`Follow-up suggestions were not made: ${error}`);
      return undefined;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  };

  return new ReadableStream<ChatEvent>({
    async pull(controller) {
      if (finished) {
        controller.close();
        return;
      }
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        const event = await suggest();
        if (event) {
          controller.enqueue(event);
        }
        controller.close();
        return;
      }
      if (value.type === 'ChunkEvent') {
        reply += value.token;
      } else if (value.type === 'DoneEvent') {
        stopped = value.finishReason === 'stop';
      }
      controller.enqueue(value);
    },
    cancel(reason) {
      finished = true;
      return reader.cancel(reason);
    },
  });
}
