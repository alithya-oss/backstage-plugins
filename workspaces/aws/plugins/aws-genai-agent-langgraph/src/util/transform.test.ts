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
import { AIMessageChunk, ToolMessage } from '@langchain/core/messages';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { extractBlocks, ResponseTransformStream } from './transform';

async function run(events: any[]): Promise<ChatEvent[]> {
  const input = new ReadableStream({
    start(controller) {
      events.forEach(e => controller.enqueue(e));
      controller.close();
    },
  });
  const out: ChatEvent[] = [];
  const reader = input
    .pipeThrough(new ResponseTransformStream('session-1', 'm-1'))
    .getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.push(value);
  }
  return out;
}

describe('ResponseTransformStream', () => {
  it('maps a run with reasoning, tool calls, a failing tool and two answers', async () => {
    const events = await run([
      {
        event: 'on_chat_model_stream',
        data: {
          chunk: new AIMessageChunk({
            content: [{ type: 'reasoning', reasoning: 'Need data. ' }],
          }),
        },
      },
      {
        event: 'on_chat_model_stream',
        data: { chunk: new AIMessageChunk('Let me look.') },
      },
      {
        // A tool-call delta carries no text and must not produce a chunk.
        event: 'on_chat_model_stream',
        data: {
          chunk: new AIMessageChunk({
            content: '',
            tool_call_chunks: [{ name: 'a', args: '{', index: 0 }],
          }),
        },
      },
      {
        event: 'on_chat_model_end',
        data: {
          output: new AIMessageChunk({
            content: 'Let me look.',
            tool_calls: [
              { id: 'c1', name: 'search', args: { term: 'foo' } },
              { id: 'c2', name: 'read', args: { path: 'x' } },
            ],
          }),
        },
      },
      {
        event: 'on_tool_start',
        name: 'search',
        run_id: 'r1',
        data: { input: { term: 'foo' } },
      },
      {
        event: 'on_tool_start',
        name: 'read',
        run_id: 'r2',
        data: { input: { path: 'x' } },
      },
      {
        event: 'on_tool_end',
        name: 'search',
        run_id: 'r1',
        data: {
          output: new ToolMessage({ content: 'found', tool_call_id: 'c1' }),
        },
      },
      {
        event: 'on_tool_error',
        name: 'read',
        run_id: 'r2',
        data: { input: { path: 'x' }, error: new Error('denied') },
      },
      {
        event: 'on_chat_model_stream',
        data: { chunk: new AIMessageChunk('Here it is.') },
      },
      { event: 'on_chat_model_end', data: { output: new AIMessageChunk('') } },
    ]);

    expect(events).toEqual([
      { type: 'ResponseEvent', sessionId: 'session-1' },
      { type: 'ReasoningEvent', token: 'Need data. ' },
      { type: 'ChunkEvent', token: 'Let me look.' },
      {
        type: 'ToolEvent',
        id: 'c1',
        name: 'search',
        input: '{"term":"foo"}',
      },
      { type: 'ToolEvent', id: 'c2', name: 'read', input: '{"path":"x"}' },
      { type: 'ToolResultEvent', id: 'c1', output: 'found', isError: false },
      { type: 'ToolResultEvent', id: 'c2', output: 'denied', isError: true },
      // The break appears only between two non-empty answer segments.
      { type: 'ChunkEvent', token: '\n\nHere it is.' },
      { type: 'DoneEvent', finishReason: 'stop', messageId: 'm-1' },
    ]);
  });

  it('adds no break when the earlier model call produced no text, and flags tool errors from the message', async () => {
    const events = await run([
      {
        event: 'on_chat_model_end',
        data: {
          output: new AIMessageChunk({
            content: '',
            tool_calls: [{ id: 'c1', name: 't', args: {} }],
          }),
        },
      },
      {
        event: 'on_tool_end',
        name: 't',
        run_id: 'r1',
        data: {
          output: new ToolMessage({
            content: [{ type: 'text', text: 'bad' }],
            tool_call_id: 'c1',
            status: 'error',
          }),
        },
      },
      {
        event: 'on_chat_model_stream',
        data: { chunk: new AIMessageChunk('Answer') },
      },
    ]);
    expect(events.slice(1, -1)).toEqual([
      { type: 'ToolEvent', id: 'c1', name: 't', input: '{}' },
      { type: 'ToolResultEvent', id: 'c1', output: 'bad', isError: true },
      { type: 'ChunkEvent', token: 'Answer' },
    ]);
  });
});

describe('extractBlocks', () => {
  const chunk = (init: any) => new AIMessageChunk(init);

  it('reads reasoning and text from each provider shape, without signatures', () => {
    expect(extractBlocks(chunk('plain'))).toEqual({
      reasoning: '',
      text: 'plain',
    });
    expect(
      extractBlocks(
        chunk({
          content: [
            { type: 'reasoning', reasoning: 'std ' },
            { type: 'text', text: 'a' },
          ],
        }),
      ),
    ).toEqual({ reasoning: 'std ', text: 'a' });
    expect(
      extractBlocks(
        chunk({
          content: [
            { type: 'reasoning_content', reasoningText: { text: 'bedrock' } },
            { type: 'reasoning_content', reasoningText: { signature: 'sig' } },
          ],
        }),
      ),
    ).toEqual({ reasoning: 'bedrock', text: '' });
    expect(
      extractBlocks(
        chunk({ content: [{ type: 'thinking', thinking: 'claude' }] }),
      ),
    ).toEqual({ reasoning: 'claude', text: '' });
    expect(
      extractBlocks(
        chunk({
          content: [
            {
              type: 'reasoning',
              summary: [{ type: 'summary_text', text: 'oa' }],
            },
          ],
        }),
      ),
    ).toEqual({ reasoning: 'oa', text: '' });
    expect(
      extractBlocks(
        chunk({
          content: 'hi',
          additional_kwargs: { reasoning_content: 'ollama' },
        }),
      ),
    ).toEqual({ reasoning: 'ollama', text: 'hi' });
  });
});
