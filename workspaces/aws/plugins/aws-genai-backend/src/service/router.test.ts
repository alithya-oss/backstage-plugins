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

import http from 'http';
import { AddressInfo } from 'net';
import express from 'express';
import request from 'supertest';
import { ConfigReader } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { createRouter } from './router';
import { AgentService } from './types';

describe('GET /v1/agents/:agent/tools', () => {
  const listAgentTools = jest.fn();
  const credentials = mockCredentials.user();

  async function makeApp() {
    const router = await createRouter({
      config: new ConfigReader({}),
      logger: mockServices.logger.mock(),
      agentService: { listAgentTools } as unknown as AgentService,
      mcpService: {} as any,
      httpAuth: mockServices.httpAuth.mock({
        credentials: jest.fn().mockResolvedValue(credentials),
      }),
    });
    return express().use(router);
  }

  beforeEach(() => jest.resetAllMocks());

  it('lists the tools of the agent, resolving the caller credentials', async () => {
    const tools = [
      { name: 'search-catalog', title: 'Search', description: 'd' },
    ];
    listAgentTools.mockResolvedValue(tools);

    const res = await request(await makeApp()).get('/v1/agents/general/tools');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ tools });
    expect(listAgentTools).toHaveBeenCalledWith({
      agentName: 'general',
      credentials,
    });
  });

  it('rejects an unknown agent instead of answering with an empty list', async () => {
    listAgentTools.mockRejectedValue(new NotFoundError('Agent x not found'));

    const res = await request(await makeApp()).get('/v1/agents/x/tools');

    expect(res.status).toBe(404);
  });
});

describe('GET /v1/agents/:agent/search-indexes', () => {
  const agentService = {
    getAgent: (name: string) => (name === 'known' ? {} : undefined),
    getSearchIndexes: async () => [
      { type: 'techdocs', title: 'TechDocs', covered: true },
    ],
  } as unknown as AgentService;

  async function app() {
    const router = await createRouter({
      config: new ConfigReader({}),
      logger: mockServices.logger.mock(),
      agentService,
      mcpService: {} as any,
      httpAuth: mockServices.httpAuth(),
    });
    return express().use(router);
  }

  it('lists the indexes of a known agent', async () => {
    const response = await request(await app()).get(
      '/v1/agents/known/search-indexes',
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      indexes: [{ type: 'techdocs', title: 'TechDocs', covered: true }],
    });
  });

  it('rejects an unknown agent', async () => {
    const response = await request(await app()).get(
      '/v1/agents/unknown/search-indexes',
    );

    expect(response.status).toBe(404);
  });

  it('rejects a malformed index scope on chat', async () => {
    const response = await request(await app())
      .post('/v1/chat')
      .send({
        userMessage: 'x',
        agentName: 'known',
        enabledSearchIndexes: 'a',
      });

    expect(response.status).toBe(400);
  });
});

describe('chat context', () => {
  const credentials = mockCredentials.user();
  const stream = jest.fn();
  const httpCredentials = jest.fn().mockResolvedValue(credentials);

  async function app() {
    const router = await createRouter({
      config: new ConfigReader({}),
      logger: mockServices.logger.mock(),
      agentService: { stream } as unknown as AgentService,
      mcpService: {} as any,
      httpAuth: mockServices.httpAuth.mock({ credentials: httpCredentials }),
    });
    return express().use(router);
  }

  beforeEach(() => {
    stream.mockReset();
    httpCredentials.mockClear();
    stream.mockResolvedValue(new ReadableStream({ start: c => c.close() }));
  });

  it('rejects an invalid context before credentials are used', async () => {
    const response = await request(await app())
      .post('/v1/chat')
      .send({ userMessage: 'x', agentName: 'a', context: { kind: 'nope' } });

    expect(response.status).toBe(400);
    expect(httpCredentials).not.toHaveBeenCalled();
    expect(stream).not.toHaveBeenCalled();
  });

  it('passes a valid context to the service and leaves requests without one unchanged', async () => {
    const context = { kind: 'entity', entityRef: 'component:default/a' };
    await request(await app())
      .post('/v1/chat')
      .send({ userMessage: 'x', agentName: 'a', context });
    expect(stream.mock.calls[0][1].context).toEqual(context);

    await request(await app())
      .post('/v1/chat')
      .send({ userMessage: 'x', agentName: 'a' });
    expect(stream.mock.calls[1][1]).not.toHaveProperty('context');
  });
});

describe('older clients', () => {
  const credentials = mockCredentials.user();
  const stream = jest.fn();
  const generate = jest.fn();
  const getUserSession = jest.fn();

  async function app() {
    const router = await createRouter({
      config: new ConfigReader({}),
      logger: mockServices.logger.mock(),
      agentService: {
        stream,
        generate,
        getUserSession,
      } as unknown as AgentService,
      mcpService: {} as any,
      httpAuth: mockServices.httpAuth.mock({
        credentials: jest.fn().mockResolvedValue(credentials),
      }),
    });
    return express()
      .use((_req, res, next) => {
        // The production app compresses responses, which provides flush().
        (res as any).flush = () => {};
        next();
      })
      .use(router);
  }

  beforeEach(() => jest.resetAllMocks());

  /** A run that produces every event type the agent can emit. */
  function runEvents() {
    return new ReadableStream({
      start(controller) {
        controller.enqueue({ type: 'ReasoningEvent', token: 'hmm' });
        controller.enqueue({
          type: 'ToolEvent',
          id: 'c1',
          name: 'a',
          input: '{}',
        });
        controller.enqueue({
          type: 'ToolResultEvent',
          id: 'c1',
          output: 'ok',
          isError: false,
        });
        controller.enqueue({ type: 'ChunkEvent', token: 'Hi' });
        controller.enqueue({ type: 'ResponseEvent', sessionId: 's1' });
        controller.enqueue({
          type: 'DoneEvent',
          finishReason: 'stop',
          messageId: 'm1',
        });
        controller.close();
      },
    });
  }

  function dataEvents(text: string) {
    return text
      .split('\n')
      .filter(line => line.startsWith('data:'))
      .map(line => JSON.parse(line.slice('data:'.length)));
  }

  it('sends exactly the opted-in events, ignoring unknown feature names', async () => {
    stream.mockResolvedValue(runEvents());
    const legacy = await request(await app())
      .post('/v1/chat')
      .send({ userMessage: 'x', agentName: 'general', toolResults: true });
    expect(dataEvents(legacy.text).map(e => e.type)).toEqual([
      'ToolEvent',
      'ToolResultEvent',
      'ChunkEvent',
      'ResponseEvent',
    ]);

    stream.mockResolvedValue(runEvents());
    const full = await request(await app())
      .post('/v1/chat')
      .send({
        userMessage: 'x',
        agentName: 'general',
        features: ['toolResults', 'reasoning', 'done', 'from-the-future'],
      });
    expect(full.status).toBe(200);
    expect(dataEvents(full.text).map(e => e.type)).toEqual([
      'ReasoningEvent',
      'ToolEvent',
      'ToolResultEvent',
      'ChunkEvent',
      'ResponseEvent',
      'DoneEvent',
    ]);

    const malformed = await request(await app())
      .post('/v1/chat')
      .send({ userMessage: 'x', agentName: 'general', features: 'done' });
    expect(malformed.status).toBe(400);
  });

  it('keeps an idle stream open with SSE comments', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    try {
      let finish: () => void = () => {};
      let started: () => void = () => {};
      const ready = new Promise<void>(resolve => {
        started = resolve;
      });
      stream.mockImplementation(async () => {
        started();
        return new ReadableStream({
          start(controller) {
            finish = () => {
              controller.enqueue({ type: 'ChunkEvent', token: 'late' });
              controller.close();
            };
          },
        });
      });
      const pending = request(await app())
        .post('/v1/chat')
        .send({ userMessage: 'x', agentName: 'general' })
        .then(r => r);
      await ready;
      await jest.advanceTimersByTimeAsync(31_000);
      finish();
      const response = await pending;
      expect(response.text.match(/^: ping$/gm)).toHaveLength(2);
      expect(dataEvents(response.text)).toEqual([
        { type: 'ChunkEvent', token: 'late' },
      ]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('cancels a run whose client left before the stream resolved', async () => {
    const cancel = jest.fn();
    let release: (s: ReadableStream) => void = () => {};
    let started: () => void = () => {};
    const ready = new Promise<void>(resolve => {
      started = resolve;
    });
    stream.mockImplementation(() => {
      started();
      return new Promise(resolve => {
        release = resolve;
      });
    });
    const server = (await app()).listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const req = http.request({
        port,
        method: 'POST',
        path: '/v1/chat',
        headers: { 'Content-Type': 'application/json' },
      });
      req.on('error', () => {});
      req.end(JSON.stringify({ userMessage: 'x', agentName: 'general' }));
      await ready;
      req.destroy();
      await new Promise(resolve => setTimeout(resolve, 50));
      release(new ReadableStream({ cancel }));
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(cancel).toHaveBeenCalledTimes(1);
    } finally {
      server.close();
    }
  });
  it('chats with only the historical fields and receives only historical events', async () => {
    stream.mockResolvedValue(runEvents());
    const response = await request(await app())
      .post('/v1/chat')
      .send({ userMessage: 'hello', agentName: 'general', sessionId: 's1' });

    expect(response.status).toBe(200);
    // No run-scope field reaches the service, so the run is unscoped.
    const [message, options] = stream.mock.calls[0];
    expect(message).toBe('hello');
    expect(options).toEqual({
      userMessage: 'hello',
      agentName: 'general',
      sessionId: 's1',
      credentials,
      signal: expect.any(AbortSignal),
    });
    const events = dataEvents(response.text);
    expect(events.map(e => e.type)).toEqual([
      'ToolEvent',
      'ChunkEvent',
      'ResponseEvent',
    ]);
    for (const event of events) {
      expect([
        'ChunkEvent',
        'ResponseEvent',
        'ToolEvent',
        'ErrorEvent',
      ]).toContain(event.type);
      expect(event).not.toHaveProperty('id');
    }
  });

  it('validates a resuming request and passes only the approvals that opted in', async () => {
    stream.mockResolvedValue(runEvents());
    const post = async (body: Record<string, unknown>) =>
      request(await app())
        .post('/v1/chat')
        .send({ agentName: 'general', sessionId: 's1', ...body });
    const approvals = [{ approvalId: 'a1', decision: 'approve' }];
    for (const body of [
      {},
      { userMessage: '' },
      { userMessage: 'hi', resume: { approvals } },
      { resume: { approvals: [] } },
      { resume: { approvals: 'a1' } },
      {
        resume: {
          approvals: Array.from({ length: 21 }, (_, i) => ({
            approvalId: `a${i}`,
            decision: 'approve',
          })),
        },
      },
      { resume: { approvals: [{ approvalId: 'a1', decision: 'maybe' }] } },
      { resume: { approvals: [{ decision: 'approve' }] } },
      { resume: { approvals: [...approvals, ...approvals] } },
      {
        resume: {
          approvals: [{ ...approvals[0], reason: 'x'.repeat(501) }],
        },
      },
    ]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(stream).not.toHaveBeenCalled();
    const ok = await post({
      resume: { approvals: [{ ...approvals[0], reason: 'fine', extra: 1 }] },
      features: ['toolResults', 'approvals', 'done'],
    });
    expect(ok.status).toBe(200);
    expect(stream.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        resume: [{ approvalId: 'a1', decision: 'approve', reason: 'fine' }],
        canApprove: true,
      }),
    );
  });
  it('sends approval requests only to a client that asked for them', async () => {
    const request_ = {
      type: 'ApprovalRequestEvent',
      approvalId: 'a1',
      toolCallId: 'c1',
      name: 'run',
      input: '{}',
      expiresAt: '2026-01-01T00:00:00.000Z',
    };
    const events = () =>
      new ReadableStream({
        start(controller) {
          controller.enqueue(request_);
          controller.close();
        },
      });
    stream.mockImplementation(async () => events());
    const without = await request(await app())
      .post('/v1/chat')
      .send({ userMessage: 'hi', agentName: 'general' });
    const withFeature = await request(await app())
      .post('/v1/chat')
      .send({
        userMessage: 'hi',
        agentName: 'general',
        features: ['approvals'],
      });
    expect(dataEvents(without.text)).toEqual([]);
    expect(dataEvents(withFeature.text)).toEqual([request_]);
  });
  it('leaves generate and session reads as they were', async () => {
    generate.mockResolvedValue({ answer: 'x' });
    getUserSession.mockResolvedValue({ sessionId: 's1' });

    const generated = await request(await app())
      .post('/v1/generate')
      .send({ userMessage: 'hi', agentName: 'general' });
    const session = await request(await app()).get('/v1/session/general/s1');

    expect(generated.status).toBe(200);
    expect(generated.body).toEqual({ answer: 'x' });
    expect(session.status).toBe(200);
    expect(session.body).toEqual({ sessionId: 's1' });
  });
});

describe('GET /v1/agents/:agent/suggestions', () => {
  const agentService = {
    getAgent: (name: string) =>
      name === 'known'
        ? { getSuggestions: () => ['What can you do?'] }
        : undefined,
  } as unknown as AgentService;

  it('lists the static suggestions of a known agent and rejects an unknown one', async () => {
    const router = await createRouter({
      config: new ConfigReader({}),
      logger: mockServices.logger.mock(),
      agentService,
      mcpService: {} as any,
      httpAuth: mockServices.httpAuth(),
    });
    const app = express().use(router);

    const known = await request(app).get('/v1/agents/known/suggestions');
    const unknown = await request(app).get('/v1/agents/unknown/suggestions');

    expect(known.status).toBe(200);
    expect(known.body).toEqual({ suggestions: ['What can you do?'] });
    expect(unknown.status).toBe(404);
  });
});
