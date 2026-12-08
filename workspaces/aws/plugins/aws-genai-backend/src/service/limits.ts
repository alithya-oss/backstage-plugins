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

/** Largest tool output streamed and stored by default, in bytes. */
export const DEFAULT_MAX_TOOL_OUTPUT_BYTES = 65536;
/** Most reasoning characters stored per answer by default. */
export const DEFAULT_MAX_REASONING_CHARS = 16000;

const TRUNCATED_MARKER = '\n… [output truncated]';

/**
 * Cuts `output` to at most `maxBytes` bytes of UTF-8 and appends a visible
 * marker. Output within the limit is returned unchanged.
 */
export function truncateOutput(output: string, maxBytes: number): string {
  if (Buffer.byteLength(output, 'utf8') <= maxBytes) {
    return output;
  }
  const cut = Buffer.from(output, 'utf8')
    .subarray(0, maxBytes)
    .toString('utf8')
    // A multi-byte character cut in half decodes to a replacement character.
    .replace(/\uFFFD+$/, '');
  return `${cut}${TRUNCATED_MARKER}`;
}

/**
 * Passes events through, cutting every tool output to `maxBytes`. The model
 * keeps the full output in the agent's own state.
 */
export function limitToolOutputs(
  source: ReadableStream<ChatEvent>,
  maxBytes: number,
): ReadableStream<ChatEvent> {
  return source.pipeThrough(
    new TransformStream<ChatEvent, ChatEvent>({
      transform(event, controller) {
        controller.enqueue(
          event.type === 'ToolResultEvent'
            ? { ...event, output: truncateOutput(event.output, maxBytes) }
            : event,
        );
      },
    }),
  );
}

/**
 * Passes a stream through and calls `onSettled` once, when it ends, fails or
 * is cancelled by its reader.
 */
export function onSettled<T>(
  source: ReadableStream<T>,
  settled: () => void,
): ReadableStream<T> {
  const reader = source.getReader();
  let called = false;
  const settle = () => {
    if (!called) {
      called = true;
      settled();
    }
  };
  return new ReadableStream<T>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          settle();
          controller.close();
          return;
        }
        controller.enqueue(value);
      } catch (e) {
        settle();
        controller.error(e);
      }
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason);
      } finally {
        settle();
      }
    },
  });
}

/**
 * Whether the request opted into an optional event type. `toolResults: true`
 * on the request counts as the `toolResults` feature. Unknown names are
 * ignored.
 */
export function readFeatures(request: {
  features?: unknown;
  toolResults?: unknown;
}): ReadonlySet<string> {
  const features = new Set<string>(
    Array.isArray(request.features)
      ? request.features.filter((f): f is string => typeof f === 'string')
      : [],
  );
  if (request.toolResults === true) {
    features.add('toolResults');
  }
  return features;
}

/**
 * What a client that declared `features` may see of `event`, or undefined when
 * it must not see the event at all. A client throws on an event type it does
 * not know, so everything it did not ask for is dropped.
 */
export function forFeatures(
  event: ChatEvent,
  features: ReadonlySet<string>,
): ChatEvent | undefined {
  switch (event.type) {
    case 'ToolResultEvent':
      return features.has('toolResults') ? event : undefined;
    case 'ReasoningEvent':
      return features.has('reasoning') ? event : undefined;
    case 'SourceEvent':
      return features.has('sources') ? event : undefined;
    case 'ApprovalRequestEvent':
      return features.has('approvals') ? event : undefined;
    case 'SuggestionsEvent':
      return features.has('suggestions') ? event : undefined;
    case 'DoneEvent':
      return features.has('done') ? event : undefined;
    case 'ToolEvent': {
      if (features.has('toolResults') || event.id === undefined) {
        return event;
      }
      const { id: _id, ...legacy } = event;
      return legacy;
    }
    default:
      return event;
  }
}
