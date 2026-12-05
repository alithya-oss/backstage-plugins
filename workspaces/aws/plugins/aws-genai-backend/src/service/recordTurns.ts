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
  ToolInvocation,
} from '@alithya-oss/backstage-plugins-aws-genai-common';

/**
 * Passes a run's events through untouched while collecting the turns they
 * make up, and hands those turns to `persist` once the run terminates.
 *
 * Nothing is persisted for a run that ended before any reply text arrived. A
 * run that failed, or was cancelled, after some text is persisted with its
 * reply marked interrupted. `persist` is never allowed to fail the run.
 */
export function recordTurns(
  source: ReadableStream<ChatEvent>,
  prompt: string,
  persist: (turns: ConversationTurn[]) => Promise<void>,
  onPersistError: (error: unknown) => void,
): ReadableStream<ChatEvent> {
  const reader = source.getReader();
  let reply = '';
  let failed = false;
  let settled = false;
  const invocations: ToolInvocation[] = [];

  const settle = async (aborted: boolean) => {
    if (settled) {
      return;
    }
    settled = true;
    if (!reply) {
      return;
    }
    const assistant: ConversationTurn = { role: 'assistant', content: reply };
    if (invocations.length > 0) {
      assistant.toolInvocations = invocations;
    }
    if (failed || aborted) {
      assistant.interrupted = true;
    }
    try {
      await persist([{ role: 'user', content: prompt }, assistant]);
    } catch (e) {
      onPersistError(e);
    }
  };

  const observe = (event: ChatEvent) => {
    switch (event.type) {
      case 'ChunkEvent':
        reply += event.token;
        break;
      case 'ToolEvent':
        invocations.push({
          id: event.id ?? `tool-${invocations.length + 1}`,
          name: event.name,
          input: event.input,
        });
        break;
      case 'ToolResultEvent': {
        const invocation = invocations.find(i => i.id === event.id);
        if (invocation) {
          invocation.output = event.output;
          invocation.isError = event.isError;
        }
        break;
      }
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
