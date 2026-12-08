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
// langfuse-langchain loads an ESM dynamic import that crashes the jest worker
jest.mock('langfuse-langchain', () => ({ CallbackHandler: jest.fn() }));
import { MemorySaver } from '@langchain/langgraph';
import {
  AIMessage,
  AIMessageChunk,
  BaseMessage,
} from '@langchain/core/messages';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatGenerationChunk, ChatResult } from '@langchain/core/outputs';
import { CallbackManagerForLLMRun } from '@langchain/core/callbacks/manager';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { LangGraphReactAgentType } from './LangGraphReactAgentType';

/** Answers with the human messages it was shown, so a test sees its history. */
class EchoHistoryModel extends BaseChatModel {
  _llmType() {
    return 'fake-echo';
  }
  bindTools() {
    return this as any;
  }
  private reply(messages: BaseMessage[]) {
    const shown = messages
      .filter(m => m.getType() === 'human')
      .map(m => m.content)
      .join(' | ');
    return `saw: ${shown}`;
  }
  async _generate(messages: BaseMessage[]): Promise<ChatResult> {
    return {
      generations: [{ text: '', message: new AIMessage(this.reply(messages)) }],
    };
  }
  async *_streamResponseChunks(
    messages: BaseMessage[],
    _options: unknown,
    runManager?: CallbackManagerForLLMRun,
  ) {
    const text = this.reply(messages);
    const chunk = new ChatGenerationChunk({
      text,
      message: new AIMessageChunk(text),
    });
    yield chunk;
    await runManager?.handleLLMNewToken(
      text,
      undefined,
      undefined,
      undefined,
      undefined,
      { chunk },
    );
  }
}
const credentials = { principal: { type: 'user' } } as any;
async function answer(stream: Promise<ReadableStream<ChatEvent>>) {
  const reader = (await stream).getReader();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    if (value.type === 'ChunkEvent') {
      text += value.token;
    }
  }
}

describe('LangGraphReactAgentType branching', () => {
  it('reports checkpoints and runs from an earlier one without the later turns', async () => {
    const agent = new LangGraphReactAgentType(
      new EchoHistoryModel({}),
      {} as any,
      [],
      new MemorySaver(),
      { messagesMaxTokens: 0 },
      { memory: 'in-memory', recursionLimit: 25 },
      {},
    );
    const run = (message: string, isNew: boolean, checkpointId?: string) =>
      answer(
        agent.stream(message, 's1', isNew, [], [], {} as any, {
          credentials,
          ...(checkpointId && { checkpointId }),
        }),
      );
    expect(await agent.getCheckpointId('s1', 'latest')).toBeUndefined();

    expect(await run('one', true)).toBe('saw: one');
    const afterOne = await agent.getCheckpointId('s1', 'latest');
    expect(await run('two', false)).toBe('saw: one | two');
    const first = await agent.getCheckpointId('s1', 'first');

    // Edit the second message: the model sees the first answer, not the old second.
    expect(await run('two again', false, afterOne)).toBe(
      'saw: one | two again',
    );
    expect(await agent.getCheckpointId('s1', 'latest')).not.toBe(afterOne);
    expect(await agent.getCheckpointId('s1', 'first')).toBe(first);

    // Edit the first message: the fork starts before any message.
    expect(await run('uno', true, first)).toBe('saw: uno');

    expect(await agent.hasCheckpoint('s1', afterOne!)).toBe(true);
    expect(await agent.hasCheckpoint('s1', 'unknown')).toBe(false);
    expect(await agent.hasCheckpoint('other', afterOne!)).toBe(false);
  });
});
