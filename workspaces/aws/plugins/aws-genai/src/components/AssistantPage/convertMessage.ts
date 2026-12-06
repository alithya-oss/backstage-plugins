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

import type { ThreadMessageLike } from '@assistant-ui/react';
import type {
  AssistantTurn,
  AssistantTurnStatus,
} from './assistantThreadTypes';

type MessageStatus = NonNullable<ThreadMessageLike['status']>;
type MessageContent = Exclude<ThreadMessageLike['content'], string>;
type ToolCallPart = Extract<MessageContent[number], { type: 'tool-call' }>;

function toMessageStatus(status: AssistantTurnStatus): MessageStatus {
  switch (status.type) {
    case 'running':
      return { type: 'running' };
    case 'complete':
      return { type: 'complete', reason: 'stop' };
    case 'cancelled':
      return { type: 'incomplete', reason: 'cancelled' };
    case 'error':
    default:
      return { type: 'incomplete', reason: 'error', error: status.message };
  }
}

function parseArgs(input: string): ToolCallPart['args'] {
  try {
    const parsed = JSON.parse(input);
    return parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

/**
 * Converts a turn into the shape the runtime reads.
 *
 * An assistant turn is each invocation as a `tool-call` part keyed by its id,
 * in start order, then one `text` part with the text accumulated so far. The
 * part omits `result` while the invocation is running, so an outcome fills the
 * same part in place instead of adding a second one.
 */
export function convertMessage(turn: AssistantTurn): ThreadMessageLike {
  if (turn.role === 'user') {
    return {
      role: 'user',
      id: turn.id,
      content: [{ type: 'text', text: turn.text }],
    };
  }

  const toolCalls: ToolCallPart[] = (turn.invocations ?? []).map(
    invocation => ({
      type: 'tool-call',
      toolCallId: invocation.id,
      toolName: invocation.name,
      args: parseArgs(invocation.input),
      argsText: invocation.input,
      ...(invocation.output === undefined ? {} : { result: invocation.output }),
      ...(invocation.isError === undefined
        ? {}
        : { isError: invocation.isError }),
    }),
  );

  return {
    role: 'assistant',
    id: turn.id,
    content: [...toolCalls, { type: 'text', text: turn.text }],
    ...(turn.status ? { status: toMessageStatus(turn.status) } : {}),
  };
}
