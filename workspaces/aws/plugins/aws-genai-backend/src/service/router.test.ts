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
    getSearchIndexes: () => [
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
