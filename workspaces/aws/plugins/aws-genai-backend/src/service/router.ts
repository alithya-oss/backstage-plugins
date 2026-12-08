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
import Router from 'express-promise-router';
import { HttpAuthService, LoggerService } from '@backstage/backend-plugin-api';
import { AgentService } from './types';
import {
  ChatApprovalDecision,
  ChatRequest,
  GenerateRequest,
  ChatEvent,
  EndSessionRequest,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { McpService } from './McpService';
import { Validator } from 'jsonschema';
import { MiddlewareFactory } from '@backstage/backend-defaults/rootHttpRouter';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { MAX_TITLE_LENGTH } from '../database';
import { validateChatContext } from './chatContext';
import { forFeatures, readFeatures } from './limits';

/** Interval of the SSE comment that keeps an idle stream open. */
const KEEP_ALIVE_MS = 15_000;

const MAX_APPROVALS = 20;
const MAX_REASON_LENGTH = 500;
/**
 * A chat request holds either a user message or the answers to the approvals
 * a run paused on, never both and never neither.
 */
function validateResume(
  payload: ChatRequest,
): ChatApprovalDecision[] | undefined {
  const hasMessage =
    typeof payload.userMessage === 'string' && payload.userMessage !== '';
  if (payload.regenerate) {
    if (hasMessage || payload.resume !== undefined) {
      throw new InputError(
        'regenerate cannot be sent with userMessage or resume',
      );
    }
    return undefined;
  }
  if (payload.resume === undefined) {
    if (!hasMessage) {
      throw new InputError('userMessage or resume is required');
    }
    return undefined;
  }
  if (hasMessage) {
    throw new InputError('userMessage and resume cannot be sent together');
  }
  const approvals: unknown = payload.resume?.approvals;
  if (
    !Array.isArray(approvals) ||
    approvals.length === 0 ||
    approvals.length > MAX_APPROVALS
  ) {
    throw new InputError(
      `resume.approvals must hold between 1 and ${MAX_APPROVALS} entries`,
    );
  }
  const seen = new Set<string>();
  for (const item of approvals) {
    if (
      typeof item?.approvalId !== 'string' ||
      item.approvalId === '' ||
      seen.has(item.approvalId) ||
      (item.decision !== 'approve' && item.decision !== 'reject') ||
      (item.reason !== undefined &&
        (typeof item.reason !== 'string' ||
          item.reason.length > MAX_REASON_LENGTH))
    ) {
      throw new InputError(
        `Each resume approval needs a distinct approvalId, a decision of approve or reject and a reason of at most ${MAX_REASON_LENGTH} characters`,
      );
    }
    seen.add(item.approvalId);
  }
  return approvals.map(({ approvalId, decision, reason }) => ({
    approvalId,
    decision,
    ...(reason !== undefined && { reason }),
  }));
}
const MESSAGE_ID = /^[A-Za-z0-9_.:-]{1,100}$/;
/**
 * Checks where in the conversation a chat request starts: `parentMessageId`,
 * `regenerate` and `messageIds` are all optional, and a regenerated answer
 * names the user turn it answers.
 */
function validateBranch(payload: ChatRequest) {
  const { parentMessageId, regenerate, messageIds } = payload;
  if (
    parentMessageId !== undefined &&
    parentMessageId !== null &&
    !(typeof parentMessageId === 'string' && MESSAGE_ID.test(parentMessageId))
  ) {
    throw new InputError('parentMessageId must be a message id or null');
  }
  if (regenerate !== undefined && typeof regenerate !== 'boolean') {
    throw new InputError('regenerate must be a boolean');
  }
  if (regenerate && typeof parentMessageId !== 'string') {
    throw new InputError('regenerate needs the parentMessageId it answers');
  }
  if (messageIds !== undefined) {
    const { user, assistant, ...rest } = (messageIds ?? {}) as Record<
      string,
      unknown
    >;
    if (
      messageIds === null ||
      typeof messageIds !== 'object' ||
      Object.keys(rest).length > 0 ||
      [user, assistant].some(
        id =>
          id !== undefined && !(typeof id === 'string' && MESSAGE_ID.test(id)),
      ) ||
      (user !== undefined && user === assistant)
    ) {
      throw new InputError(
        'messageIds holds distinct user and assistant ids of letters, digits, and _ . : -',
      );
    }
  }
  if (
    payload.resume !== undefined &&
    (parentMessageId !== undefined || regenerate)
  ) {
    throw new InputError('resume cannot start a branch');
  }
}
/**
 * @public
 */
export interface RouterOptions {
  config: Config;
  logger: LoggerService;
  agentService: AgentService;
  mcpService: McpService;
  httpAuth: HttpAuthService;
}

/**
 * @public
 */
export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { logger, agentService, mcpService, httpAuth, config } = options;

  const router = Router();
  router.use(express.json());

  router.post('/v1/chat', async (request, response) => {
    const payload = request.body as ChatRequest;

    if (
      payload.enabledSearchIndexes !== undefined &&
      !(
        Array.isArray(payload.enabledSearchIndexes) &&
        payload.enabledSearchIndexes.every(i => typeof i === 'string')
      )
    ) {
      response.status(400).send('enabledSearchIndexes must be a string array');
      return;
    }

    if (payload.features !== undefined && !Array.isArray(payload.features)) {
      response.status(400).send('features must be a string array');
      return;
    }
    validateBranch(payload);
    const resume = validateResume(payload);
    const features = readFeatures(payload);
    const context = validateChatContext(payload.context);

    const credentials = await httpAuth.credentials(request);

    const abortController = new AbortController();

    const run: { reader?: ReadableStreamDefaultReader<ChatEvent> } = {};
    // The response closes when the client disconnects; the request can close
    // earlier, once its body is read.
    response.on('close', () => {
      abortController.abort();
      // Ends the run's stream for whoever records it and releases the
      // conversation for its next run, even when the agent ignores the abort.
      run.reader?.cancel().catch(() => {});
    });

    // Resolved before the stream starts, so a refused run (unknown, foreign
    // or ended conversation) is answered with an error status.
    const { resume: _resume, ...chatOptions } = payload;
    const stream = await agentService.stream(payload.userMessage ?? '', {
      ...chatOptions,
      ...(context && { context }),
      ...(resume && { resume }),
      ...(features.has('approvals') && { canApprove: true }),
      ...(features.has('suggestions') && { suggestions: true }),
      credentials,
      signal: abortController.signal,
    });

    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      Connection: 'keep-alive',
      'Cache-Control': 'no-cache',
    });

    const reader = stream.getReader();
    run.reader = reader;
    // The client may have left while the stream was being resolved, before
    // there was a reader for the close handler to cancel.
    if (abortController.signal.aborted) {
      reader.cancel().catch(() => {});
      response.end();
      return;
    }

    // Reasoning models can stay silent for long and proxies close an idle
    // stream. Clients ignore an SSE comment.
    const keepAlive = setInterval(() => {
      response.write(': ping\n\n');
      // @ts-ignore
      response.flush?.();
    }, KEEP_ALIVE_MS);

    try {
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        // A client throws on an event type it does not know, so only what it
        // opted into is sent.
        const visible = forFeatures(value, features);
        if (!visible) continue;

        response.write(stringifyEvent(visible));

        // @ts-ignore
        response.flush();
      }
    } catch (e: any) {
      logger.error(`Agent stream failed: ${e}`, e);

      response.write(
        stringifyEvent({
          type: 'ErrorEvent',
          message: e.message,
        }),
      );
    } finally {
      clearInterval(keepAlive);
      reader.releaseLock();
    }

    response.end();
  });

  router.get('/v1/agents/:agent/search-indexes', async (request, response) => {
    // Credentials are resolved the way the chat endpoint resolves them.
    const credentials = await httpAuth.credentials(request);

    const { agent } = request.params;

    if (!agentService.getAgent(agent)) {
      response.status(404).json({ error: `Agent ${agent} not found` });
      return;
    }

    response.json({
      indexes: await agentService.getSearchIndexes(agent, credentials),
    });
  });

  router.post('/v1/generate', async (request, response) => {
    const payload = request.body as GenerateRequest;

    if (payload.responseFormat) {
      try {
        new Validator().addSchema(payload.responseFormat);
      } catch (error) {
        response.status(400).send('Invalid response format schema');
        return;
      }
    }

    const credentials = await httpAuth.credentials(request);

    const abortController = new AbortController();

    request.on('close', () => {
      abortController.abort();
    });

    const answer = await agentService.generate(payload.prompt, {
      ...payload,
      credentials,
      signal: abortController.signal,
    });

    response.json({ ...answer });
  });

  router.get('/v1/agents/:agent/tools', async (request, response) => {
    const credentials = await httpAuth.credentials(request);

    const tools = await agentService.listAgentTools({
      agentName: request.params.agent,
      credentials,
    });

    response.json({ tools });
  });

  router.get('/v1/session/:agent/:sessionId', async (request, response) => {
    const { agent, sessionId } = request.params;

    const credentials = await httpAuth.credentials(request);

    const session = await agentService.getUserSession({
      agentName: agent,
      sessionId,
      credentials,
    });

    if (!session) {
      response.status(404).send();
      return;
    }

    response.json(session);
  });

  router.get('/v1/conversations/:agent', async (request, response) => {
    const { agent } = request.params;
    const credentials = await httpAuth.credentials(request);

    const limit = Number(request.query.limit);

    const conversations = await agentService.getConversations({
      agentName: agent,
      credentials,
      limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
    });

    response.json({ conversations });
  });

  router.get(
    '/v1/conversations/:agent/:sessionId',
    async (request, response) => {
      const { agent, sessionId } = request.params;
      const credentials = await httpAuth.credentials(request);
      if (request.query.branches === 'all') {
        const branches = await agentService.getConversationBranches({
          agentName: agent,
          sessionId,
          credentials,
        });
        if (!branches) {
          response.status(404).send();
          return;
        }
        response.json(branches);
        return;
      }
      const turns = await agentService.getConversationTurns({
        agentName: agent,
        sessionId,
        credentials,
      });

      if (!turns) {
        response.status(404).send();
        return;
      }

      response.json({ sessionId, turns });
    },
  );

  router.patch(
    '/v1/conversations/:agent/:sessionId',
    async (request, response) => {
      const { agent, sessionId } = request.params;
      const credentials = await httpAuth.credentials(request);
      const { title, pinned } = (request.body ?? {}) as {
        title?: unknown;
        pinned?: unknown;
      };
      const trimmed = typeof title === 'string' ? title.trim() : undefined;
      if (
        (title !== undefined &&
          (trimmed === undefined ||
            trimmed.length < 1 ||
            Array.from(trimmed).length > MAX_TITLE_LENGTH)) ||
        (pinned !== undefined && typeof pinned !== 'boolean') ||
        (title === undefined && pinned === undefined)
      ) {
        throw new InputError(
          `Expected a title of 1 to ${MAX_TITLE_LENGTH} characters and/or a boolean pinned`,
        );
      }
      if (trimmed !== undefined) {
        await agentService.renameConversation({
          agentName: agent,
          sessionId,
          title: trimmed,
          credentials,
        });
      }
      if (pinned !== undefined) {
        await agentService.setConversationPinned({
          agentName: agent,
          sessionId,
          pinned: pinned as boolean,
          credentials,
        });
      }
      response.status(204).send();
    },
  );
  router.put(
    '/v1/conversations/:agent/:sessionId/head',
    async (request, response) => {
      const { agent, sessionId } = request.params;
      const credentials = await httpAuth.credentials(request);
      const { messageId } = (request.body ?? {}) as { messageId?: unknown };
      if (typeof messageId !== 'string' || !MESSAGE_ID.test(messageId)) {
        throw new InputError('Expected the messageId of a stored turn');
      }
      await agentService.setConversationHead({
        agentName: agent,
        sessionId,
        messageId,
        credentials,
      });
      response.status(204).send();
    },
  );
  router.delete(
    '/v1/conversations/:agent/:sessionId',
    async (request, response) => {
      const { agent, sessionId } = request.params;
      const credentials = await httpAuth.credentials(request);
      await agentService.deleteConversation({
        agentName: agent,
        sessionId,
        credentials,
      });
      response.status(204).send();
    },
  );
  router.get('/v1/agents/:agent/suggestions', async (request, response) => {
    await httpAuth.credentials(request);

    const agent = agentService.getAgent(request.params.agent);
    if (!agent) {
      response
        .status(404)
        .json({ error: `Agent ${request.params.agent} not found` });
      return;
    }

    response.json({ suggestions: agent.getSuggestions() });
  });

  router.get('/v1/agents/:agent/model', async (request, response) => {
    await httpAuth.credentials(request);
    response.json({ model: agentService.getModelStatus(request.params.agent) });
  });
  router.post('/v1/agents/:agent/model/check', async (request, response) => {
    await httpAuth.credentials(request);
    response.json({
      model: await agentService.checkModel(request.params.agent),
    });
  });
  router.post('/v1/endSession', async (request, response) => {
    const payload = request.body as EndSessionRequest;

    const credentials = await httpAuth.credentials(request);

    await agentService.endSession({
      ...payload,
      credentials,
    });

    response.status(200).send();
  });

  router.post('/v1/mcp/:agent', async (request, response) => {
    const { agent } = request.params;

    const credentials = await httpAuth.credentials(request);

    try {
      const server = mcpService.getServer({
        agentName: agent,
        credentials,
      });
      const transport: StreamableHTTPServerTransport =
        new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
        });
      response.on('close', () => {
        transport.close();
        server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(request, response, request.body);
    } catch (error) {
      logger.error('Error handling MCP request:', error as Error);
      if (!response.headersSent) {
        response.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: 'Internal server error',
          },
          id: null,
        });
      }
    }
  });

  router.get('/health', (_, response) => {
    logger.info('PONG!');
    response.json({ status: 'ok' });
  });

  const middleware = MiddlewareFactory.create({ logger, config });
  router.use(middleware.error());

  return router;
}

function stringifyEvent(event: ChatEvent) {
  const data = `data: ${JSON.stringify(event)}\n\n`;

  return data;
}
