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
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { MiddlewareFactory } from '@backstage/backend-defaults/rootHttpRouter';
import { ConflictError, NotFoundError } from '@backstage/errors';
import { createRouter } from './router';
import { AgentService } from './types';
import { MAX_TITLE_LENGTH } from '../database';

describe('conversation history routes', () => {
  const agentService = {
    stream: jest.fn(),
    getConversations: jest.fn(),
    getConversationTurns: jest.fn(),
    getConversationBranches: jest.fn(),
    setConversationHead: jest.fn(),
    renameConversation: jest.fn(),
    setConversationPinned: jest.fn(),
    deleteConversation: jest.fn(),
    getModelStatus: jest.fn(),
    checkModel: jest.fn(),
  } as unknown as jest.Mocked<AgentService>;

  async function app() {
    const logger = mockServices.logger.mock();
    const config = mockServices.rootConfig();
    const router = await createRouter({
      config,
      logger,
      agentService,
      mcpService: {} as any,
      httpAuth: mockServices.httpAuth(),
    });
    const server = express();
    server.use(router);
    server.use(MiddlewareFactory.create({ logger, config }).error());
    return server;
  }

  beforeEach(() => jest.resetAllMocks());

  it('lists conversations, bounded by the requested limit', async () => {
    const conversations = [
      { sessionId: 's1', title: 't', lastActivity: '2026-01-01T00:00:00.000Z' },
    ];
    agentService.getConversations.mockResolvedValue(conversations);

    const res = await request(await app()).get(
      '/v1/conversations/agent?limit=7',
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ conversations });
    expect(agentService.getConversations).toHaveBeenCalledWith({
      agentName: 'agent',
      credentials: expect.objectContaining({ principal: expect.anything() }),
      limit: 7,
    });
  });

  it('answers an empty list when the user has no conversation', async () => {
    agentService.getConversations.mockResolvedValue([]);
    const res = await request(await app()).get('/v1/conversations/agent');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ conversations: [] });
  });

  it('reads a conversation with its interrupted marker', async () => {
    const turns = [
      { role: 'user' as const, content: 'q' },
      { role: 'assistant' as const, content: 'par', interrupted: true },
    ];
    agentService.getConversationTurns.mockResolvedValue(turns);

    const res = await request(await app())
      .get('/v1/conversations/agent/s1')
      .set('Authorization', mockCredentials.user.header());

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sessionId: 's1', turns });
  });

  it('answers 404 for an unknown or foreign conversation', async () => {
    agentService.getConversationTurns.mockResolvedValue(undefined);
    const res = await request(await app()).get('/v1/conversations/agent/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({});
  });

  it.each([
    [new NotFoundError('no'), 404],
    [new ConflictError('ended'), 409],
  ])('refuses a chat run with an error status (%s)', async (error, status) => {
    agentService.stream.mockRejectedValue(error);
    const res = await request(await app())
      .post('/v1/chat')
      .send({ userMessage: 'hi', agentName: 'agent', sessionId: 's1' });
    expect(res.status).toBe(status);
  });

  it('renames and pins a conversation, trimming the title', async () => {
    const res = await request(await app())
      .patch('/v1/conversations/agent/s1')
      .send({ title: '  New name  ', pinned: true });
    expect(res.status).toBe(204);
    expect(agentService.renameConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        agentName: 'agent',
        sessionId: 's1',
        title: 'New name',
      }),
    );
    expect(agentService.setConversationPinned).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 's1', pinned: true }),
    );
  });

  it.each([
    [{}],
    [{ title: '   ' }],
    [{ title: 'x'.repeat(MAX_TITLE_LENGTH + 1) }],
    [{ title: 5 }],
    [{ pinned: 'yes' }],
  ])('refuses an invalid update %j', async body => {
    const res = await request(await app())
      .patch('/v1/conversations/agent/s1')
      .send(body);
    expect(res.status).toBe(400);
    expect(agentService.renameConversation).not.toHaveBeenCalled();
    expect(agentService.setConversationPinned).not.toHaveBeenCalled();
  });

  it('answers 404 when updating or deleting a foreign conversation', async () => {
    agentService.renameConversation.mockRejectedValue(new NotFoundError('no'));
    agentService.deleteConversation.mockRejectedValue(new NotFoundError('no'));
    const patch = await request(await app())
      .patch('/v1/conversations/agent/foreign')
      .send({ title: 'x' });
    const del = await request(await app()).delete(
      '/v1/conversations/agent/foreign',
    );
    expect(patch.status).toBe(404);
    expect(del.status).toBe(404);
  });

  it('deletes a conversation', async () => {
    const res = await request(await app()).delete('/v1/conversations/agent/s1');
    expect(res.status).toBe(204);
    expect(agentService.deleteConversation).toHaveBeenCalledWith(
      expect.objectContaining({ agentName: 'agent', sessionId: 's1' }),
    );
  });

  it('lists every branch, moves the head and validates branch requests', async () => {
    const branches = {
      sessionId: 's1',
      headId: 'a2',
      turns: [
        {
          id: 'u1',
          parentId: null,
          role: 'user',
          content: 'q',
          canBranch: true,
        },
        { id: 'a1', parentId: 'u1', role: 'assistant', content: 'x' },
        { id: 'a2', parentId: 'u1', role: 'assistant', content: 'y' },
      ],
    };
    agentService.getConversationBranches.mockResolvedValueOnce(branches as any);
    const all = await request(await app()).get(
      '/v1/conversations/agent/s1?branches=all',
    );
    expect(all.status).toBe(200);
    expect(all.body).toEqual(branches);
    expect(agentService.getConversationTurns).not.toHaveBeenCalled();
    agentService.getConversationBranches.mockResolvedValueOnce(undefined);
    expect(
      (await request(await app()).get('/v1/conversations/agent/x?branches=all'))
        .status,
    ).toBe(404);

    const head = await request(await app())
      .put('/v1/conversations/agent/s1/head')
      .send({ messageId: 'a1' });
    expect(head.status).toBe(204);
    expect(agentService.setConversationHead).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 's1', messageId: 'a1' }),
    );
    for (const body of [{}, { messageId: 5 }, { messageId: 'a b' }]) {
      expect(
        (
          await request(await app())
            .put('/v1/conversations/agent/s1/head')
            .send(body)
        ).status,
      ).toBe(400);
    }
    agentService.setConversationHead.mockRejectedValueOnce(
      new NotFoundError('no'),
    );
    expect(
      (
        await request(await app())
          .put('/v1/conversations/agent/s1/head')
          .send({ messageId: 'gone' })
      ).status,
    ).toBe(404);

    const server = await app();
    const chat = (body: object) =>
      request(server)
        .post('/v1/chat')
        .send({ agentName: 'agent', sessionId: 's1', ...body });
    for (const body of [
      { regenerate: true },
      { regenerate: true, parentMessageId: 'u1', userMessage: 'again' },
      { regenerate: 'yes', parentMessageId: 'u1' },
      { userMessage: 'hi', parentMessageId: 7 },
      { userMessage: 'hi', messageIds: { user: 'same', assistant: 'same' } },
      { userMessage: 'hi', messageIds: { user: 'no spaces' } },
      { userMessage: 'hi', messageIds: { other: 'x' } },
      {
        resume: { approvals: [{ approvalId: 'a', decision: 'approve' }] },
        parentMessageId: 'a1',
      },
    ]) {
      expect((await chat(body)).status).toBe(400);
    }
    expect(agentService.stream).not.toHaveBeenCalled();
    agentService.stream.mockRejectedValueOnce(new ConflictError('gone'));
    expect(
      (await chat({ regenerate: true, parentMessageId: 'u1' })).status,
    ).toBe(409);
    expect(agentService.stream).toHaveBeenCalledWith(
      '',
      expect.objectContaining({ regenerate: true, parentMessageId: 'u1' }),
    );
  });
  it('reads and checks the model, answering 404 for an unknown agent', async () => {
    const model = { provider: 'ollama', status: 'configured' as const };
    agentService.getModelStatus.mockReturnValue(model);
    agentService.checkModel.mockResolvedValue({
      ...model,
      status: 'connected',
    });
    const read = await request(await app()).get('/v1/agents/agent/model');
    expect(read.body).toEqual({ model });
    const check = await request(await app()).post(
      '/v1/agents/agent/model/check',
    );
    expect(check.body.model.status).toBe('connected');
    agentService.getModelStatus.mockImplementation(() => {
      throw new NotFoundError('no agent');
    });
    expect(
      (await request(await app()).get('/v1/agents/nope/model')).status,
    ).toBe(404);
  });
});
