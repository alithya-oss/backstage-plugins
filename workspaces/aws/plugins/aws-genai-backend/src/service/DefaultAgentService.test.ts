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

import { DefaultAgentService } from './DefaultAgentService';
import { Agent } from '../agent/Agent';
import {
  ChatEvent,
  ChatSession,
  GenerateResponse,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { SessionStore } from '../database';
import { ConflictError } from '@backstage/errors';
import { ConfigReader } from '@backstage/config';

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const loggerMock = mockServices.logger.mock();
const userInfoMock = mockServices.userInfo.mock({
  getUserInfo: jest.fn(_ => {
    return Promise.resolve({
      userEntityRef: 'user:default/guest',
      ownershipEntityRefs: [],
    });
  }),
});
const credentials = mockCredentials.user('user:default/guest');

describe('DefaultAgentService', () => {
  let agentMock: jest.Mocked<Agent>;
  let service: DefaultAgentService;
  let sessionStoreMock: jest.Mocked<SessionStore>;

  beforeEach(() => {
    agentMock = {
      stream: jest.fn(),
      generate: jest.fn(),
      getName: jest.fn().mockReturnValue('testAgent'),
      getDescription: jest.fn().mockReturnValue('Test Agent'),
      listTools: jest.fn(),
    } as unknown as jest.Mocked<Agent>;

    sessionStoreMock = {
      createSession({
        agent,
        sessionId,
        principal,
        ended,
      }: {
        agent: string;
        sessionId: string;
        principal: string;
        ended: boolean;
      }) {
        return {
          agent,
          sessionId,
          principal,
          created: new Date(),
          lastActivity: new Date(),
          ended: ended ? new Date() : undefined,
        } as ChatSession;
      },
      getSession(agent: string, sessionId: string, principal: string) {
        return {
          agent,
          sessionId,
          principal,
          created: new Date(),
          lastActivity: new Date(),
        } as ChatSession;
      },
      updateSession(session: ChatSession) {
        return session;
      },
      getLastTurn: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<SessionStore>;

    const agents = new Map<string, Agent>([['testAgent', agentMock]]);
    service = new DefaultAgentService(
      loggerMock,
      userInfoMock,
      agents,
      sessionStoreMock,
    );
  });

  describe('stream', () => {
    it('should call agent.stream with correct parameters', async () => {
      const userMessage = 'Hello';
      const options = {
        agentName: 'testAgent',
        sessionId: 'test-session',
        credentials,
      };
      const mockStream = new ReadableStream<ChatEvent>({
        start: c => c.close(),
      });

      agentMock.stream.mockResolvedValue(mockStream);

      const result = await service.stream(userMessage, options);

      expect(agentMock.stream).toHaveBeenCalledWith(
        userMessage,
        'test-session',
        false,
        expect.arrayContaining([
          expect.objectContaining({
            name: 'testAgent',
            description: 'Test Agent',
          }),
        ]),
        {
          credentials,
          userEntityRef: { kind: 'user', name: 'guest', namespace: 'default' },
        },
      );
      expect(await result.getReader().read()).toEqual({
        done: true,
        value: undefined,
      });
    });

    it('should generate a new session ID if not provided', async () => {
      const userMessage = 'Hello';
      const options = { agentName: 'testAgent', credentials };

      agentMock.stream.mockResolvedValue(
        new ReadableStream<ChatEvent>({ start: c => c.close() }),
      );

      await service.stream(userMessage, options);

      expect(agentMock.stream).toHaveBeenCalledWith(
        userMessage,
        expect.stringMatching(uuidRegex),
        true,
        expect.arrayContaining([
          expect.objectContaining({
            name: 'testAgent',
            description: 'Test Agent',
          }),
        ]),
        {
          credentials,
          userEntityRef: { kind: 'user', name: 'guest', namespace: 'default' },
        },
      );
    });

    it('should pass the enabled actions down to the agent', async () => {
      agentMock.stream.mockResolvedValue(
        new ReadableStream<ChatEvent>({ start: c => c.close() }),
      );

      await service.stream('Hello', {
        agentName: 'testAgent',
        credentials,
        enabledActions: ['search-catalog'],
      });

      expect(agentMock.stream).toHaveBeenCalledWith(
        'Hello',
        expect.any(String),
        true,
        expect.any(Array),
        expect.objectContaining({ enabledActions: ['search-catalog'] }),
      );
    });

    it('should throw an error if specified agent is not found', async () => {
      const userMessage = 'Hello';
      const options = { agentName: 'nonExistentAgent', credentials };

      await expect(service.stream(userMessage, options)).rejects.toThrow(
        'Agent nonExistentAgent not found',
      );
    });
  });

  describe('listAgentTools', () => {
    it('should delegate to the agent', async () => {
      const tools = [{ name: 'a', title: 'A', description: 'd' }];
      agentMock.listTools.mockResolvedValue(tools);

      await expect(
        service.listAgentTools({ agentName: 'testAgent', credentials }),
      ).resolves.toBe(tools);
      expect(agentMock.listTools).toHaveBeenCalledWith(
        credentials,
        expect.any(Array),
      );
    });

    it('should reject an unknown agent', async () => {
      await expect(
        service.listAgentTools({ agentName: 'nope', credentials }),
      ).rejects.toThrow('Agent nope not found');
    });
  });

  describe('generate', () => {
    it('should call agent.generate with correct parameters', async () => {
      const prompt = 'Test prompt';
      const options = {
        agentName: 'testAgent',
        credentials,
        responseFormat: { test: 'dummy' },
      };

      agentMock.generate.mockResolvedValue({} as GenerateResponse);

      await service.generate(prompt, options);

      expect(agentMock.generate).toHaveBeenCalledWith(
        prompt,
        expect.stringMatching(uuidRegex),
        expect.arrayContaining([
          expect.objectContaining({
            name: 'testAgent',
            description: 'Test Agent',
          }),
        ]),
        {
          credentials,
          userEntityRef: { kind: 'user', name: 'guest', namespace: 'default' },
          responseFormat: { test: 'dummy' },
        },
      );
    });

    it('should throw an error if specified agent is not found', async () => {
      const prompt = 'Test prompt';
      const options = { agentName: 'nonExistentAgent', credentials };

      await expect(service.generate(prompt, options)).rejects.toThrow(
        'Agent nonExistentAgent not found',
      );
    });
  });

  describe('search index scope', () => {
    const indexes = [
      { type: 'techdocs', title: 'TechDocs', actions: ['search-techdocs'] },
    ];

    beforeEach(() => {
      service = new DefaultAgentService(
        loggerMock,
        userInfoMock,
        new Map([['testAgent', agentMock]]),
        sessionStoreMock,
        indexes,
      );
      agentMock.stream.mockResolvedValue(
        new ReadableStream<ChatEvent>({ start: c => c.close() }),
      );
    });

    it('forwards the enabled indexes with the configured ones', async () => {
      await service.stream('Hi', {
        agentName: 'testAgent',
        credentials,
        enabledSearchIndexes: [],
      });

      expect(agentMock.stream.mock.calls[0][4]).toEqual(
        expect.objectContaining({
          searchScope: { indexes, enabledIndexes: [] },
        }),
      );
    });

    it('forwards no scope when the field is absent', async () => {
      await service.stream('Hi', { agentName: 'testAgent', credentials });

      expect(agentMock.stream.mock.calls[0][4]).not.toHaveProperty(
        'searchScope',
      );
    });

    it('reports which indexes the agent granted actions cover', async () => {
      (agentMock as any).getGrantedActionNames = jest
        .fn()
        .mockResolvedValue(['techdocs:search-techdocs', 'search-techdocs']);

      expect(await service.getSearchIndexes('testAgent', credentials)).toEqual([
        { type: 'techdocs', title: 'TechDocs', covered: true },
      ]);
      await expect(
        service.getSearchIndexes('nope', credentials),
      ).rejects.toThrow('Agent nope not found');
    });
  });

  describe('getAgent', () => {
    it('should return the correct agent', () => {
      const result = service.getAgent('testAgent');
      expect(result).toBe(agentMock);
    });

    it('should return undefined for non-existent agent', () => {
      const result = service.getAgent('nonExistentAgent');
      expect(result).toBeUndefined();
    });
  });

  describe('conversation history', () => {
    const owner = 'user:default/guest';

    function eventStream(events: ChatEvent[]) {
      return new ReadableStream<ChatEvent>({
        start(controller) {
          events.forEach(e => controller.enqueue(e));
          controller.close();
        },
      });
    }

    async function drain(stream: ReadableStream<ChatEvent>) {
      const reader = stream.getReader();
      const out: ChatEvent[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return out;
        out.push(value);
      }
    }

    function build(store: Partial<jest.Mocked<SessionStore>>) {
      return new DefaultAgentService(
        loggerMock,
        userInfoMock,
        new Map<string, Agent>([['testAgent', agentMock]]),
        {
          getLastTurn: jest.fn().mockResolvedValue(undefined),
          ...store,
        } as SessionStore,
      );
    }

    const replyEvents: ChatEvent[] = [
      { type: 'ChunkEvent', token: 'hi' },
      { type: 'ResponseEvent', sessionId: 's1' },
    ];

    it('stores the turns of a run for an end user, continuing an owned session', async () => {
      const appendTurns = jest.fn().mockResolvedValue(undefined);
      const svc = build({
        getSession: jest.fn().mockResolvedValue({
          sessionId: 's1',
          principal: owner,
        } as ChatSession),
        appendTurns,
      });
      agentMock.stream.mockResolvedValue(eventStream(replyEvents));

      const result = await svc.stream('hello', {
        agentName: 'testAgent',
        sessionId: 's1',
        credentials,
      });
      expect(await drain(result)).toEqual(replyEvents);
      expect(appendTurns).toHaveBeenCalledWith(
        'testAgent',
        's1',
        'user:default/guest',
        [
          { role: 'user', content: 'hello' },
          {
            role: 'assistant',
            content: 'hi',
            parts: [{ type: 'text', text: 'hi' }],
          },
        ],
      );
    });

    it('refuses a second run on a conversation with one in flight, and caps tool outputs', async () => {
      const svc = new DefaultAgentService(
        loggerMock,
        userInfoMock,
        new Map<string, Agent>([['testAgent', agentMock]]),
        {
          getLastTurn: jest.fn().mockResolvedValue(undefined),
          getSession: jest.fn().mockResolvedValue({
            sessionId: 's1',
            principal: owner,
          } as ChatSession),
          appendTurns: jest.fn().mockResolvedValue(undefined),
        } as unknown as SessionStore,
        [],
        undefined,
        { maxToolOutputBytes: 4, maxReasoningChars: 10 },
      );
      agentMock.stream.mockResolvedValue(
        eventStream([
          { type: 'ToolEvent', id: 't1', name: 'x', input: '{}' },
          {
            type: 'ToolResultEvent',
            id: 't1',
            output: 'abcdef',
            isError: false,
          },
          { type: 'ChunkEvent', token: 'ok' },
        ]),
      );
      const first = await svc.stream('a', {
        agentName: 'testAgent',
        sessionId: 's1',
        credentials,
      });
      await expect(
        svc.stream('b', {
          agentName: 'testAgent',
          sessionId: 's1',
          credentials,
        }),
      ).rejects.toThrow(ConflictError);

      const events = await drain(first);
      expect(events[1]).toEqual({
        type: 'ToolResultEvent',
        id: 't1',
        output: 'abcd\n… [output truncated]',
        isError: false,
      });

      // Settled, so the conversation takes its next run.
      agentMock.stream.mockResolvedValue(eventStream(replyEvents));
      await expect(
        svc
          .stream('c', { agentName: 'testAgent', sessionId: 's1', credentials })
          .then(drain),
      ).resolves.toEqual(replyEvents);
    });

    it('cites sources found in the full tool output, stores them as parts and survives a broken extractor', async () => {
      const appendTurns = jest.fn().mockResolvedValue(undefined);
      const svc = new DefaultAgentService(
        loggerMock,
        userInfoMock,
        new Map<string, Agent>([['testAgent', agentMock]]),
        {
          getLastTurn: jest.fn().mockResolvedValue(undefined),
          getSession: jest.fn().mockResolvedValue({
            sessionId: 's1',
            principal: owner,
          } as ChatSession),
          appendTurns,
        } as unknown as SessionStore,
        [],
        undefined,
        { maxToolOutputBytes: 4, maxReasoningChars: 10 },
        undefined,
        [
          {
            tools: ['my-plugin:*'],
            extract: () => {
              throw new Error('broken');
            },
          },
          {
            tools: ['my-plugin:lookup'],
            extract: ({ output }) => [
              {
                kind: 'web',
                title: 'Page',
                url: 'https://example.com/p',
                snippet: JSON.stringify(output),
              },
            ],
          },
        ],
      );
      agentMock.listTools.mockResolvedValue([
        {
          name: 'lookup',
          id: 'my-plugin:lookup',
          title: 'Lookup',
          kind: 'action',
        },
      ] as any);
      agentMock.stream.mockResolvedValue(
        eventStream([
          { type: 'ToolEvent', id: 't1', name: 'lookup', input: '{}' },
          {
            type: 'ToolResultEvent',
            id: 't1',
            output: '{"long":"abcdefgh"}',
            isError: false,
          },
          { type: 'ChunkEvent', token: 'ok' },
        ]),
      );
      const events = await drain(
        await svc.stream('a', {
          agentName: 'testAgent',
          sessionId: 's1',
          credentials,
        }),
      );
      expect(events.map(e => e.type)).toEqual([
        'ToolEvent',
        'ToolResultEvent',
        'SourceEvent',
        'ChunkEvent',
      ]);
      // The extractor read the output before it was cut for the stream.
      expect(events[2]).toMatchObject({
        id: 'web:https://example.com/p',
        snippet: '{"long":"abcdefgh"}',
        toolCallId: 't1',
      });
      expect(loggerMock.warn).toHaveBeenCalledWith(
        expect.stringContaining('broken'),
      );
      const [, , , turns] = appendTurns.mock.calls[0];
      expect(turns[1].parts.map((part: { type: string }) => part.type)).toEqual(
        ['tool-call', 'source', 'text'],
      );
    });
    it('forwards adopter source extractors given to fromConfig next to the built-in ones', async () => {
      jest.spyOn(Agent, 'fromConfig').mockResolvedValue(agentMock);
      const svc = await DefaultAgentService.fromConfig(
        new ConfigReader({
          genai: {
            agents: { testAgent: { description: 'd', prompt: 'p' } },
          },
        }),
        {
          agentTypeFactories: [{ getTypeName: () => 'test' } as any],
          toolkit: {} as any,
          userInfo: userInfoMock,
          logger: loggerMock,
          sessionStore: {
            getLastTurn: jest.fn().mockResolvedValue(undefined),
            getSession: jest.fn().mockResolvedValue({
              sessionId: 's1',
              principal: owner,
            } as ChatSession),
            appendTurns: jest.fn().mockResolvedValue(undefined),
          } as unknown as SessionStore,
          actions: {} as any,
          sourceExtractors: [
            {
              tools: ['my-plugin:lookup'],
              extract: () => [
                { kind: 'web', title: 'Page', url: 'https://example.com/p' },
              ],
            },
          ],
        },
      );
      agentMock.listTools.mockResolvedValue([
        { name: 'lookup', id: 'my-plugin:lookup', title: 'L', kind: 'action' },
      ] as any);
      agentMock.stream.mockResolvedValue(
        eventStream([
          { type: 'ToolEvent', id: 't1', name: 'lookup', input: '{}' },
          { type: 'ToolResultEvent', id: 't1', output: '{}', isError: false },
        ]),
      );
      const events = await drain(
        await svc.stream('a', {
          agentName: 'testAgent',
          sessionId: 's1',
          credentials,
        }),
      );
      expect(events.map(e => e.type)).toContain('SourceEvent');
    });
    it('passes the resolved context to the agent only, never to the stored turns', async () => {
      const appendTurns = jest.fn().mockResolvedValue(undefined);
      const resolveContext = jest.fn().mockResolvedValue('CONTEXT TEXT');
      const svc = new DefaultAgentService(
        loggerMock,
        userInfoMock,
        new Map<string, Agent>([['testAgent', agentMock]]),
        {
          getLastTurn: jest.fn().mockResolvedValue(undefined),
          getSession: jest.fn().mockResolvedValue({
            sessionId: 's1',
            principal: owner,
          } as ChatSession),
          appendTurns,
        } as unknown as SessionStore,
        [],
        resolveContext,
      );
      const context = { kind: 'catalog' as const };
      agentMock.stream.mockResolvedValue(eventStream(replyEvents));

      await drain(
        await svc.stream('hello', {
          agentName: 'testAgent',
          sessionId: 's1',
          credentials,
          context,
        }),
      );
      expect(resolveContext).toHaveBeenCalledWith(context, credentials);
      expect(agentMock.stream.mock.calls[0][4]).toEqual(
        expect.objectContaining({ runContext: 'CONTEXT TEXT' }),
      );
      expect(JSON.stringify(appendTurns.mock.calls)).not.toContain(
        'CONTEXT TEXT',
      );
      expect(appendTurns.mock.calls[0][3][0]).toEqual({
        role: 'user',
        content: 'hello',
      });

      agentMock.stream.mockResolvedValue(eventStream(replyEvents));
      await drain(
        await svc.stream('hello', {
          agentName: 'testAgent',
          sessionId: 's1',
          credentials,
        }),
      );
      expect(agentMock.stream.mock.calls[1][4]).not.toHaveProperty(
        'runContext',
      );
    });

    it('still delivers the reply when storing fails', async () => {
      const svc = build({
        getSession: jest
          .fn()
          .mockResolvedValue({ sessionId: 's1' } as ChatSession),
        appendTurns: jest.fn().mockRejectedValue(new Error('db down')),
      });
      agentMock.stream.mockResolvedValue(eventStream(replyEvents));

      const result = await svc.stream('hello', {
        agentName: 'testAgent',
        sessionId: 's1',
        credentials,
      });
      expect(await drain(result)).toEqual(replyEvents);
      expect(loggerMock.error).toHaveBeenCalled();
    });

    it('stores nothing for a caller that is not an end user', async () => {
      const appendTurns = jest.fn();
      const svc = build({
        createSession: jest
          .fn()
          .mockResolvedValue({ sessionId: 's1' } as ChatSession),
        appendTurns,
      });
      agentMock.stream.mockResolvedValue(eventStream(replyEvents));

      const result = await svc.stream('hello', {
        agentName: 'testAgent',
        credentials: mockCredentials.service('plugin:other'),
      });
      expect(await drain(result)).toEqual(replyEvents);
      expect(appendTurns).not.toHaveBeenCalled();
    });

    it('refuses a run naming a conversation the user does not own', async () => {
      const svc = build({ getSession: jest.fn().mockResolvedValue(undefined) });
      await expect(
        svc.stream('hello', {
          agentName: 'testAgent',
          sessionId: 'foreign',
          credentials,
        }),
      ).rejects.toThrow(/not found/);
      expect(agentMock.stream).not.toHaveBeenCalled();
    });

    it('refuses to continue an ended conversation but still reads it', async () => {
      const ended = { sessionId: 's1', ended: new Date() } as ChatSession;
      const turns = [{ role: 'user', content: 'q' }] as const;
      const svc = build({
        getSession: jest.fn().mockResolvedValue(ended),
        getTurns: jest.fn().mockResolvedValue(turns),
      });
      await expect(
        svc.stream('hello', {
          agentName: 'testAgent',
          sessionId: 's1',
          credentials,
        }),
      ).rejects.toThrow(/has ended/);
      expect(
        await svc.getConversationTurns({
          agentName: 'testAgent',
          sessionId: 's1',
          credentials,
        }),
      ).toBe(turns);
    });

    it('scopes list and read to the calling principal', async () => {
      const getRecentConversations = jest.fn().mockResolvedValue([]);
      const getTurns = jest.fn().mockResolvedValue(undefined);
      const svc = build({ getRecentConversations, getTurns });

      await svc.getConversations({
        agentName: 'testAgent',
        credentials,
        limit: 5,
      });
      await svc.getConversationTurns({
        agentName: 'testAgent',
        sessionId: 'x',
        credentials,
      });
      expect(getRecentConversations).toHaveBeenCalledWith(
        'testAgent',
        owner,
        5,
      );
      expect(getTurns).toHaveBeenCalledWith('testAgent', 'x', owner);
    });
  });
});
