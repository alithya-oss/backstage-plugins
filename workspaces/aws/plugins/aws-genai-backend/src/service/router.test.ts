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
import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { createRouter } from './router';
import { AgentService } from './types';

describe('GET /v1/agents/:agent/search-indexes', () => {
  const agentService = {
    getAgent: jest.fn((name: string) => (name === 'known' ? {} : undefined)),
    getSearchIndexes: jest
      .fn()
      .mockReturnValue([
        { type: 'techdocs', title: 'TechDocs', covered: true },
      ]),
    stream: jest.fn(),
  } as unknown as AgentService;
  const httpAuth = mockServices.httpAuth();

  async function app() {
    const router = await createRouter({
      config: new ConfigReader({}),
      logger: mockServices.logger.mock(),
      agentService,
      mcpService: {} as any,
      httpAuth,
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
