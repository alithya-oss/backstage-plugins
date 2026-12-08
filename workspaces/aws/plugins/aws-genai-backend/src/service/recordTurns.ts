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

import { DEFAULT_MAX_REASONING_CHARS } from './limits';
import {
  ChatEvent,
  ConversationPart,
  ConversationTurn,
  ToolInvocation,
} from '@alithya-oss/backstage-plugins-aws-genai-common';

/**
 * Passes a run's events through untouched while collecting the turns they
 * make up, and hands those turns to `persist` once the run terminates.
 *
 * Nothing is persisted for a run that ended before any reply text arrived. A
 * run that failed, or was cancelled, after some text is persisted with its
 * reply marked interrupted. `persist` is never allowed to fail the run.
 *
 * The assistant turn keeps the order in which the run produced reasoning, text,
 * tool calls and sources. Reasoning is stored up to `maxReasoningChars` per turn.
 *
 * A run that paused for approval is stored with its pending calls marked, even
 * when it produced no text. With `continueFrom`, the run resumes that stored
 * assistant turn: its events extend the turn, and `persist` gets only that
 * turn, whole, instead of a new prompt and reply.
 */
export function recordTurns(
  source: ReadableStream<ChatEvent>,
  prompt: string,
  persist: (turns: ConversationTurn[]) => Promise<void>,
  onPersistError: (error: unknown) => void,
  options: {
    maxReasoningChars?: number;
    continueFrom?: ConversationTurn;
    now?: () => Date;
  } = {},
): ReadableStream<ChatEvent> {
  const {
    maxReasoningChars = DEFAULT_MAX_REASONING_CHARS,
    continueFrom,
    now = () => new Date(),
  } = options;
  const reader = source.getReader();
  let reply = continueFrom?.content ?? '';
  let failed = false;
  let settled = false;
  let paused = false;
  // Text of a resumed run follows what the paused run already answered.
  let needBreak = reply !== '';
  const parts: ConversationPart[] = (continueFrom?.parts ?? []).map(part => ({
    ...part,
  }));
  const invocations: ToolInvocation[] = parts.flatMap(part => {
    if (part.type !== 'tool-call') {
      return [];
    }
    const { type: _type, ...invocation } = part;
    return [invocation];
  });
  let reasoningChars = parts.reduce(
    (total, part) => total + (part.type === 'reasoning' ? part.text.length : 0),
    0,
  );

  const settle = async (aborted: boolean) => {
    if (settled) {
      return;
    }
    settled = true;
    if (!reply && !paused && !continueFrom) {
      return;
    }
    const assistant: ConversationTurn = { role: 'assistant', content: reply };
    if (invocations.length > 0) {
      assistant.toolInvocations = invocations;
    }
    assistant.parts = parts;
    if (failed || aborted) {
      assistant.interrupted = true;
    }
    try {
      await persist(
        continueFrom
          ? [assistant]
          : [{ role: 'user', content: prompt }, assistant],
      );
    } catch (e) {
      onPersistError(e);
    }
  };

  const observe = (event: ChatEvent) => {
    switch (event.type) {
      case 'ChunkEvent': {
        reply +=
          needBreak && !/^\n/.test(event.token)
            ? `\n\n${event.token}`
            : event.token;
        needBreak = false;
        const last = parts[parts.length - 1];
        if (last?.type === 'text') {
          last.text += event.token;
        } else {
          // The break that separates two answer segments belongs to `reply`,
          // not to the start of a part.
          const text = event.token.replace(/^\n+/, '');
          if (text) {
            parts.push({ type: 'text', text });
          }
        }
        break;
      }
      case 'ReasoningEvent': {
        const room = maxReasoningChars - reasoningChars;
        if (room <= 0 || !event.token) {
          break;
        }
        const token = event.token.slice(0, room);
        reasoningChars += token.length;
        const last = parts[parts.length - 1];
        if (last?.type === 'reasoning') {
          last.text += token;
        } else {
          parts.push({ type: 'reasoning', text: token });
        }
        break;
      }
      case 'ToolEvent': {
        const invocation: ToolInvocation = {
          id: event.id ?? `tool-${invocations.length + 1}`,
          name: event.name,
          input: event.input,
        };
        invocations.push(invocation);
        parts.push({ type: 'tool-call', ...invocation });
        break;
      }
      case 'SourceEvent': {
        const { type: _type, ...cited } = event;
        if (!parts.some(p => p.type === 'source' && p.id === cited.id)) {
          parts.push({ type: 'source', ...cited });
        }
        break;
      }
      case 'ToolResultEvent': {
        const invocation = invocations.find(i => i.id === event.id);
        if (invocation) {
          invocation.output = event.output;
          invocation.isError = event.isError;
          const part = parts.find(
            p => p.type === 'tool-call' && p.id === event.id,
          );
          if (part?.type === 'tool-call') {
            part.output = event.output;
            part.isError = event.isError;
          }
        }
        break;
      }
      case 'ApprovalRequestEvent': {
        paused = true;
        const invocation = invocations.find(i => i.id === event.toolCallId);
        if (invocation) {
          invocation.approval = {
            id: event.approvalId,
            state: 'pending',
            requestedAt: now().toISOString(),
            expiresAt: event.expiresAt,
          };
          const part = parts.find(
            p => p.type === 'tool-call' && p.id === event.toolCallId,
          );
          if (part?.type === 'tool-call') {
            part.approval = { ...invocation.approval };
          }
        }
        break;
      }
      case 'DoneEvent':
        paused = paused || event.finishReason === 'approval';
        break;
      case 'ErrorEvent':
        failed = true;
        break;
      default:
        break;
    }
  };

  return new ReadableStream<ChatEvent>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          await settle(false);
          controller.close();
          return;
        }
        observe(value);
        controller.enqueue(value);
      } catch (e) {
        failed = true;
        await settle(false);
        controller.error(e);
      }
    },
    async cancel(reason) {
      await settle(true);
      await reader.cancel(reason);
    },
  });
}
