/**
 * @jest-environment node
 */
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

import { AgentApiClient } from './AgentApiClient';
import { ChatServiceUnavailableError } from './AgentApi';

const encoder = new TextEncoder();

function sse(...events: object[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const event of events) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
        );
      }
      controller.close();
    },
  });
}

function createClient(fetch: jest.Mock) {
  return new AgentApiClient({
    discoveryApi: { getBaseUrl: async () => 'http://backend/api/aws-genai' },
    fetchApi: { fetch },
  });
}

const request = {
  userMessage: 'hi',
  sessionId: undefined,
  agentName: 'general',
  enabledActions: ['search-catalog'],
  enabledSearchIndexes: [],
  toolResults: true,
};

async function collect(stream: AsyncGenerator<unknown>) {
  const events: unknown[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

describe('AgentApiClient', () => {
  it('streams a well-formed run and sends the run scope in the body', async () => {
    const events = [
      { type: 'ResponseEvent', sessionId: 's1' },
      { type: 'ToolEvent', id: 't1', name: 'search-catalog', input: '{}' },
      { type: 'ToolResultEvent', id: 't1', output: 'ok', isError: false },
      { type: 'ChunkEvent', token: 'Hi' },
    ];
    const fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, body: sse(...events) });

    expect(await collect(createClient(fetch).chatStream(request))).toEqual(
      events,
    );
    expect(fetch.mock.calls[0][0]).toBe('http://backend/api/aws-genai/v1/chat');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      userMessage: 'hi',
      agentName: 'general',
      enabledActions: ['search-catalog'],
      enabledSearchIndexes: [],
      toolResults: true,
    });
  });

  it('ignores keep-alive comments between events', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(': ping\n\n'));
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: 'ChunkEvent', token: 'Hi' })}\n\n`,
          ),
        );
        controller.enqueue(encoder.encode(': ping\n\n'));
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              type: 'DoneEvent',
              finishReason: 'stop',
              messageId: 'm1',
            })}\n\n`,
          ),
        );
        controller.close();
      },
    });
    const fetch = jest.fn().mockResolvedValue({ ok: true, body });
    expect(await collect(createClient(fetch).chatStream(request))).toEqual([
      { type: 'ChunkEvent', token: 'Hi' },
      { type: 'DoneEvent', finishReason: 'stop', messageId: 'm1' },
    ]);
  });

  it('passes through a stream ending in an ErrorEvent', async () => {
    const events = [
      { type: 'ChunkEvent', token: 'Hi' },
      { type: 'ErrorEvent', message: 'agent failed' },
    ];
    const fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, body: sse(...events) });

    expect(await collect(createClient(fetch).chatStream(request))).toEqual(
      events,
    );
  });

  it('throws ChatServiceUnavailableError when the service is unreachable, while chatSync still folds it into an ErrorEvent', async () => {
    const fetch = jest.fn().mockRejectedValue(new Error('Failed to fetch'));
    const client = createClient(fetch);
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(collect(client.chatStream(request))).rejects.toBeInstanceOf(
      ChatServiceUnavailableError,
    );
    expect(await collect(client.chatSync(request))).toEqual([
      { type: 'ErrorEvent', message: 'Failed to fetch' },
    ]);
  });

  it('rethrows the abort rather than reporting it as an outage', async () => {
    const controller = new AbortController();
    const abort = new DOMException('Aborted', 'AbortError');
    const fetch = jest.fn().mockImplementation(async () => {
      controller.abort();
      throw abort;
    });

    await expect(
      collect(createClient(fetch).chatStream(request, controller.signal)),
    ).rejects.toBe(abort);
  });

  it('reads the catalogues and the conversation history', async () => {
    const json = (body: unknown, status = 200) => ({
      ok: status === 200,
      status,
      statusText: 'x',
      json: async () => body,
    });
    const fetch = jest.fn().mockImplementation(async (url: string) => {
      if (url.endsWith('/agents/general/tools'))
        return json({ tools: [{ name: 'a', title: 'A' }] });
      if (url.endsWith('/agents/general/suggestions'))
        return json({ suggestions: ['Hi'] });
      if (url.endsWith('/search-indexes'))
        return json({ indexes: [{ type: 't', title: 'T', covered: true }] });
      if (url.endsWith('/conversations/general?limit=5'))
        return json({
          conversations: [{ sessionId: 's', lastActivity: 'now' }],
        });
      if (url.endsWith('/conversations/general/s'))
        return json({ turns: [{ role: 'user', content: 'q' }] });
      if (url.endsWith('/conversations/general/s?branches=all'))
        return json({ sessionId: 's', headId: 'u', turns: [] });
      return json({}, 404);
    });
    const client = createClient(fetch);

    expect(await client.getAgentTools('general')).toEqual([
      { name: 'a', title: 'A' },
    ]);
    expect(await client.getSearchIndexes('general')).toHaveLength(1);
    expect(await client.getAgentSuggestions('general')).toEqual(['Hi']);
    expect(await client.getConversations('general', { limit: 5 })).toHaveLength(
      1,
    );
    expect(await client.getConversationTurns('general', 's')).toHaveLength(1);
    expect(
      await client.getConversationTurns('general', 'gone'),
    ).toBeUndefined();
    expect(await client.getConversationBranches('general', 's')).toEqual({
      sessionId: 's',
      headId: 'u',
      turns: [],
    });
    expect(
      await client.getConversationBranches('general', 'gone'),
    ).toBeUndefined();
  });
  it('reads the model status, checks it on request, and changes conversations', async () => {
    const model = { provider: 'ollama', modelId: 'm', status: 'configured' };
    const fetch = jest
      .fn()
      .mockImplementation(async (url: string, init?: { method?: string }) => {
        if (url.endsWith('/agents/general/model/check'))
          return {
            ok: true,
            status: 200,
            json: async () => ({ model: { ...model, status: 'connected' } }),
          };
        if (url.endsWith('/agents/general/model'))
          return { ok: true, status: 200, json: async () => ({ model }) };
        if (
          init?.method === 'PATCH' &&
          url.endsWith('/conversations/general/gone')
        )
          return { ok: false, status: 404, statusText: 'Not Found' };
        return { ok: true, status: 204 };
      });
    const client = createClient(fetch);
    expect(await client.getModelStatus('general')).toEqual(model);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await client.checkModel('general')).status).toBe('connected');
    expect(fetch.mock.calls[1][1].method).toBe('POST');
    await client.renameConversation('general', 's 1', 'New title');
    expect(fetch.mock.calls[2][0]).toBe(
      'http://backend/api/aws-genai/v1/conversations/general/s%201',
    );
    expect(fetch.mock.calls[2][1].method).toBe('PATCH');
    expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({
      title: 'New title',
    });
    await client.setConversationPinned('general', 's', true);
    expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({ pinned: true });
    await client.deleteConversation('general', 's');
    expect(fetch.mock.calls[4][1].method).toBe('DELETE');
    await client.setConversationHead('general', 's', 'm1');
    expect(fetch.mock.calls[5][0]).toBe(
      'http://backend/api/aws-genai/v1/conversations/general/s/head',
    );
    expect(fetch.mock.calls[5][1].method).toBe('PUT');
    expect(JSON.parse(fetch.mock.calls[5][1].body)).toEqual({
      messageId: 'm1',
    });
    await expect(
      client.renameConversation('general', 'gone', 'x'),
    ).rejects.toThrow('Not Found');
  });
});
