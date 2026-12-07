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
import { AIMessageChunk } from '@langchain/core/messages';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { ResponseTransformStream } from './transform';

async function run(events: any[]): Promise<ChatEvent[]> {
  const input = new ReadableStream({
    start(controller) {
      events.forEach(e => controller.enqueue(e));
      controller.close();
    },
  });
  const out: ChatEvent[] = [];
  const reader = input
    .pipeThrough(new ResponseTransformStream('session-1'))
    .getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.push(value);
  }
  return out;
}

describe('ResponseTransformStream', () => {
  it('maps stream events to chat events', async () => {
    const events = await run([
      {
        event: 'on_chat_model_stream',
        data: { chunk: new AIMessageChunk('Hello') },
      },
      {
        event: 'on_chat_model_stream',
        data: {
          chunk: new AIMessageChunk({
            content: [
              { type: 'text', text: 'Block ' },
              { type: 'text', text: 'text' },
            ],
          }),
        },
      },
      {
        event: 'on_chat_model_stream',
        data: {
          chunk: new AIMessageChunk({
            content: '',
            tool_call_chunks: [{ name: 'tool', args: '{', index: 0 }],
          }),
        },
      },
      { event: 'on_chat_model_end', data: {} },
      {
        event: 'on_tool_start',
        name: 'my-tool',
        data: { input: { input: 'query' } },
      },
    ]);

    expect(events).toEqual([
      { type: 'ResponseEvent', sessionId: 'session-1' },
      { type: 'ChunkEvent', token: 'Hello' },
      { type: 'ChunkEvent', token: 'Block text' },
      { type: 'ChunkEvent', token: '\n\n' },
      { type: 'ToolEvent', name: 'my-tool', input: 'query' },
    ]);
  });
});
