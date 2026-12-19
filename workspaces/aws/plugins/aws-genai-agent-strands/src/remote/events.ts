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

import { randomUUID } from 'node:crypto';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { describeProviderError } from '../errors';

/**
 * Maps the lines a deployed AgentCore Runtime agent streams to chat events.
 *
 * One line is one JSON object, optionally prefixed by `data: ` (server-sent
 * events). Recognised `type` values are `text` (`token`), `tool` (`id`, `name`,
 * `input`), `toolResult` (`id`, `output`, `isError`), `error` (`message`) and
 * `done`. Any other line or kind is ignored, so a runtime can add its own.
 *
 * @internal
 */
export class RemoteEventMapper {
  private done = false;

  constructor(
    private readonly sessionId: string,
    private readonly messageId: string = randomUUID(),
  ) {}

  /** The first event of every run. */
  start(): ChatEvent {
    return { type: 'ResponseEvent', sessionId: this.sessionId };
  }

  /** Whether the runtime has said the answer is complete. */
  get finished(): boolean {
    return this.done;
  }

  /** The event that ends a stream the runtime closed without saying `done`. */
  finish(): ChatEvent[] {
    return this.done ? [] : this.mapDone();
  }

  mapLine(line: string): ChatEvent[] {
    const trimmed = line.trim();
    const text = trimmed.startsWith('data:')
      ? trimmed.slice('data:'.length).trim()
      : trimmed;
    if (!text.startsWith('{')) {
      return [];
    }
    let event: any;
    try {
      event = JSON.parse(text);
    } catch {
      return [];
    }
    if (this.done) {
      return [];
    }
    switch (event?.type) {
      case 'text':
        return typeof event.token === 'string' && event.token
          ? [{ type: 'ChunkEvent', token: event.token }]
          : [];
      case 'tool':
        return typeof event.name === 'string'
          ? [
              {
                type: 'ToolEvent',
                id: typeof event.id === 'string' ? event.id : undefined,
                name: event.name,
                input:
                  typeof event.input === 'string'
                    ? event.input
                    : JSON.stringify(event.input ?? {}),
              },
            ]
          : [];
      case 'toolResult':
        return typeof event.id === 'string'
          ? [
              {
                type: 'ToolResultEvent',
                id: event.id,
                output:
                  typeof event.output === 'string'
                    ? event.output
                    : JSON.stringify(event.output ?? null),
                isError: event.isError === true,
              },
            ]
          : [];
      case 'error':
        this.done = true;
        return [
          {
            type: 'ErrorEvent',
            message: describeProviderError({
              message: typeof event.message === 'string' ? event.message : '',
            }),
          },
        ];
      case 'done':
        return this.mapDone();
      default:
        return [];
    }
  }

  private mapDone(): ChatEvent[] {
    this.done = true;
    return [
      { type: 'DoneEvent', finishReason: 'stop', messageId: this.messageId },
    ];
  }
}
