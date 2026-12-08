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

import { encodingForModel } from '@langchain/core/utils/tiktoken';
import {
  BaseMessage,
  HumanMessage,
  MessageContent,
  SystemMessage,
  trimMessages,
} from '@langchain/core/messages';

/**
 * The text of one content block that counts towards the context window:
 * answer text and reasoning text. Signatures, redacted reasoning and tool
 * blocks carry nothing the encoder can count, so they are ignored.
 */
function blockText(block: any): string {
  switch (block?.type) {
    case 'text':
      return typeof block.text === 'string' ? block.text : '';
    case 'reasoning':
      return typeof block.reasoning === 'string' ? block.reasoning : '';
    case 'thinking':
      return typeof block.thinking === 'string' ? block.thinking : '';
    case 'reasoning_content':
      return typeof block.reasoningText?.text === 'string'
        ? block.reasoningText.text
        : '';
    default:
      return '';
  }
}

async function strTokenCounter(
  messageContent: MessageContent,
): Promise<number> {
  const text =
    typeof messageContent === 'string'
      ? messageContent
      : messageContent.map(blockText).join('');
  return (await encodingForModel('gpt-4')).encode(text).length;
}

export async function tiktokenCounter(
  messages: BaseMessage[],
): Promise<number> {
  let numTokens = 3;
  const tokensPerMessage = 3;
  const tokensPerName = 1;
  const roleBuffer = 20; // Hardcoded buffer for role string

  for (const msg of messages) {
    numTokens +=
      tokensPerMessage + roleBuffer + (await strTokenCounter(msg.content));

    if (msg.name) {
      numTokens += tokensPerName + (await strTokenCounter(msg.name));
    }
  }

  return numTokens;
}

/**
 * Builds the `prompt` function of the react agent: keeps the last messages
 * within `maxTokens` (when set) and drops a cancelled human message that is
 * directly followed by another one. A `runContext` is added to the system
 * message for this call only, so it is neither counted against `maxTokens`
 * nor stored in the state.
 */
export function createPromptModifier(
  maxTokens: number | undefined,
  runContext?: string,
) {
  return async (state: { messages: BaseMessage[] }) => {
    const trimmed = maxTokens
      ? await trimMessages(state.messages, {
          maxTokens,
          strategy: 'last',
          tokenCounter: tiktokenCounter,
          includeSystem: true,
          startOn: 'human',
        })
      : [...state.messages];
    // If there are two human messages in a row at the end
    // then assume the first was cancelled
    const len = trimmed.length;
    if (
      len >= 2 &&
      trimmed[len - 1] instanceof HumanMessage &&
      trimmed[len - 2] instanceof HumanMessage
    ) {
      trimmed.splice(len - 2, 1);
    }
    if (!runContext) {
      return trimmed;
    }
    const first = trimmed[0];
    if (first instanceof SystemMessage) {
      const content: MessageContent =
        typeof first.content === 'string'
          ? `${first.content}\n\n${runContext}`
          : [...first.content, { type: 'text', text: `\n\n${runContext}` }];
      return [new SystemMessage({ content }), ...trimmed.slice(1)];
    }
    return [new SystemMessage(runContext), ...trimmed];
  };
}
