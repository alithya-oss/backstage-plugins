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

import { Agent } from './Agent';
import {
  AgentConfig,
  AgentTypeFactory,
  PeerAgentTool,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import { Toolkit } from '../tools/Toolkit';
import { CompoundEntityRef } from '@backstage/catalog-model';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';

const mockLogger = mockServices.logger.mock();
const mockConfig = new ConfigReader({});
const mockActionsRegistry = actionsRegistryServiceMock();

const credentials = mockCredentials.user('user:default/guest');

const mockDefaultAgentConfig: AgentConfig = {
  name: 'TestAgent',
  prompt: 'test',
  description: 'Test Description',
  tools: [],
  config: mockConfig,
  actions: [],
  peerAgents: [],
};

describe('Agent', () => {
  describe('constructor', () => {
    it('should create an Agent instance', () => {
      const agent = new Agent(
        mockDefaultAgentConfig,
        {} as any,
        mockLogger,
        mockActionsRegistry,
      );
      expect(agent).toBeInstanceOf(Agent);
      expect(agent.getName()).toBe('TestAgent');
      expect(agent.getDescription()).toBe('Test Description');
    });
  });

  describe('fromConfig', () => {
    it('should create an Agent instance from config', async () => {
      const mockAgentConfig: AgentConfig = {
        name: 'TestAgent',
        prompt: 'test',
        description: 'Test Description',
        tools: ['tool1', 'tool2'],
        config: mockConfig,
        actions: ['action1', 'action2'],
        peerAgents: [],
      };
      const mockAgentTypeFactory = {
        create: jest.fn().mockResolvedValue({}),
      } as unknown as AgentTypeFactory;
      const mockToolkit = {
        getToolByName: jest.fn().mockReturnValue({}),
      } as unknown as Toolkit;

      const agent = await Agent.fromConfig(
        mockAgentConfig,
        mockAgentTypeFactory,
        mockToolkit,
        mockActionsRegistry,
        mockLogger,
      );

      expect(agent).toBeInstanceOf(Agent);
      expect(agent.getName()).toBe('TestAgent');
      expect(agent.getDescription()).toBe('Test Description');
      expect(mockToolkit.getToolByName).toHaveBeenCalledTimes(2);
      expect(mockAgentTypeFactory.create).toHaveBeenCalledTimes(1);
    });

    it('should create an Agent instance with empty tools array', async () => {
      const mockAgentConfig: AgentConfig = {
        name: 'EmptyToolsAgent',
        prompt: 'test',
        description: 'Agent with no tools',
        tools: [],
        config: mockConfig,
        actions: [],
        peerAgents: [],
      };
      const mockAgentTypeFactory = {
        create: jest.fn().mockResolvedValue({}),
      } as unknown as AgentTypeFactory;
      const mockToolkit = {
        getToolByName: jest.fn(),
      } as unknown as Toolkit;

      const agent = await Agent.fromConfig(
        mockAgentConfig,
        mockAgentTypeFactory,
        mockToolkit,
        mockActionsRegistry,
        mockLogger,
      );

      expect(agent).toBeInstanceOf(Agent);
      expect(agent.getName()).toBe('EmptyToolsAgent');
      expect(agent.getDescription()).toBe('Agent with no tools');
      expect(mockToolkit.getToolByName).not.toHaveBeenCalled();
      expect(mockAgentTypeFactory.create).toHaveBeenCalledTimes(1);
    });

    it('should throw an error for unknown tool', async () => {
      const mockAgentConfig: AgentConfig = {
        name: 'TestAgent',
        prompt: 'test',
        description: 'Test Description',
        tools: ['unknownTool'],
        config: mockConfig,
        actions: [],
        peerAgents: [],
      };
      const mockAgentTypeFactory = {} as AgentTypeFactory;
      const mockToolkit = {
        getToolByName: jest.fn().mockReturnValue(null),
      } as unknown as Toolkit;

      await expect(
        Agent.fromConfig(
          mockAgentConfig,
          mockAgentTypeFactory,
          mockToolkit,
          mockActionsRegistry,
          mockLogger,
        ),
      ).rejects.toThrow('Unknown tool unknownTool');
    });
  });

  describe('getName', () => {
    it('should return the agent name', () => {
      const agent = new Agent(
        mockDefaultAgentConfig,
        {} as any,
        mockLogger,
        mockActionsRegistry,
      );
      expect(agent.getName()).toBe('TestAgent');
    });
  });

  describe('getDescription', () => {
    it('should return the agent description', () => {
      const agent = new Agent(
        mockDefaultAgentConfig,
        {} as any,
        mockLogger,
        mockActionsRegistry,
      );
      expect(agent.getDescription()).toBe('Test Description');
    });
  });

  describe('stream', () => {
    it('should call agentType.stream with correct parameters', async () => {
      const mockAgentType = {
        stream: jest.fn().mockResolvedValue(new ReadableStream()),
        generate: jest.fn().mockResolvedValue({}),
      };
      const agent = new Agent(
        mockDefaultAgentConfig,
        mockAgentType,
        mockLogger,
        mockActionsRegistry,
      );
      const userMessage = 'Hello';
      const sessionId = 'session123';
      const newSession = true;
      const userEntityRef: CompoundEntityRef = {
        kind: 'User',
        namespace: 'default',
        name: 'testuser',
      };
      const options = {
        userEntityRef,
        credentials,
      };

      await agent.stream(userMessage, sessionId, newSession, [], options);

      expect(mockAgentType.stream).toHaveBeenCalledWith(
        userMessage,
        sessionId,
        newSession,
        [],
        [],
        mockLogger,
        options,
      );
    });

    it('should forward runContext to agentType.stream only when given', async () => {
      const mockAgentType = {
        stream: jest.fn().mockResolvedValue(new ReadableStream()),
        generate: jest.fn().mockResolvedValue({}),
      };
      const agent = new Agent(
        mockDefaultAgentConfig,
        mockAgentType,
        mockLogger,
        mockActionsRegistry,
      );

      await agent.stream('Hello', 's', true, [], {
        credentials,
        runContext: 'ctx',
      });
      await agent.stream('Hello', 's', true, [], { credentials });

      expect(mockAgentType.stream.mock.calls[0][6]).toEqual({
        credentials,
        runContext: 'ctx',
      });
      expect(mockAgentType.stream.mock.calls[1][6]).not.toHaveProperty(
        'runContext',
      );
    });

    it('should return a ReadableStream', async () => {
      const mockAgentType = {
        stream: jest.fn().mockResolvedValue(new ReadableStream()),
        generate: jest.fn().mockResolvedValue({}),
      };
      const agent = new Agent(
        mockDefaultAgentConfig,
        mockAgentType,
        mockLogger,
        mockActionsRegistry,
      );

      const result = await agent.stream('Hello', 'session123', true, [], {
        credentials,
      });

      expect(result).toBeInstanceOf(ReadableStream);
    });

    it('should handle stream with no userEntityRef', async () => {
      const mockAgentType = {
        stream: jest.fn().mockResolvedValue(new ReadableStream()),
        generate: jest.fn().mockResolvedValue({}),
      };
      const agent = new Agent(
        mockDefaultAgentConfig,
        mockAgentType,
        mockLogger,
        mockActionsRegistry,
      );

      await agent.stream('Hello', 'session123', false, [], { credentials });

      expect(mockAgentType.stream).toHaveBeenCalledWith(
        'Hello',
        'session123',
        false,
        [],
        [],
        mockLogger,
        { credentials },
      );
    });

    it('should handle errors from agentType.stream', async () => {
      const mockAgentType = {
        stream: jest.fn().mockRejectedValue(new Error('Stream error')),
        generate: jest.fn().mockResolvedValue({}),
      };
      const agent = new Agent(
        mockDefaultAgentConfig,
        mockAgentType,
        mockLogger,
        mockActionsRegistry,
      );

      await expect(
        agent.stream('Hello', 'session123', true, [], { credentials }),
      ).rejects.toThrow('Stream error');
    });
  });

  describe('stream with a search index scope', () => {
    const indexes = [
      { type: 'techdocs', title: 'TechDocs', actions: ['search-techdocs'] },
      { type: 'adr', title: 'ADR', actions: ['search-adr'] },
    ];
    const action = (name: string) => ({
      id: `x:${name}`,
      name,
      schema: { input: { type: 'object', properties: {} }, output: {} },
    });
    const makeAgent = () => {
      const mockAgentType = {
        stream: jest.fn().mockResolvedValue(new ReadableStream()),
      };
      const actions = {
        list: jest.fn().mockResolvedValue({
          actions: [action('search-techdocs'), action('search-adr')],
        }),
      };
      const agent = new Agent(
        {
          ...mockDefaultAgentConfig,
          actions: ['search-techdocs', 'search-adr'],
        },
        mockAgentType as any,
        mockLogger,
        actions as any,
      );
      return { agent, mockAgentType };
    };
    const offered = (mockAgentType: { stream: jest.Mock }) =>
      mockAgentType.stream.mock.calls[0][3].map((a: any) => a.name);

    it('withholds a tool bound to a disabled index', async () => {
      const { agent, mockAgentType } = makeAgent();

      await agent.stream('Hi', 's', true, [], {
        credentials,
        searchScope: { indexes, enabledIndexes: ['adr'] },
      });

      expect(offered(mockAgentType)).toEqual(['search-adr']);
    });

    it('offers no search tool when no index is enabled', async () => {
      const { agent, mockAgentType } = makeAgent();

      await agent.stream('Hi', 's', true, [], {
        credentials,
        searchScope: { indexes, enabledIndexes: [] },
      });

      expect(offered(mockAgentType)).toEqual([]);
    });

    it('offers every granted tool without a scope, and hides the scope from the agent type', async () => {
      const { agent, mockAgentType } = makeAgent();

      await agent.stream('Hi', 's', true, [], { credentials });

      expect(offered(mockAgentType)).toEqual(['search-techdocs', 'search-adr']);
      expect(mockAgentType.stream.mock.calls[0][6]).toEqual({ credentials });
    });

    it('does not pass the scope on to the agent type', async () => {
      const { agent, mockAgentType } = makeAgent();

      await agent.stream('Hi', 's', true, [], {
        credentials,
        searchScope: { indexes, enabledIndexes: ['adr'] },
      });

      expect(mockAgentType.stream.mock.calls[0][6]).toEqual({ credentials });
    });
  });

  describe('listTools', () => {
    const action = (pluginId: string, name: string, destructive = false) => ({
      id: `${pluginId}:${name}`,
      pluginId,
      name,
      title: `Title ${name}`,
      description: `About ${name}`,
      schema: { input: { type: 'object', properties: {} }, output: {} },
      attributes: { readOnly: !destructive, destructive, idempotent: true },
    });
    const registry = {
      list: jest.fn().mockResolvedValue({
        actions: [
          action('catalog', 'get-entity'),
          action('catalog', 'unregister', true),
          action('aws-genai', 'invoke-agent'),
        ],
      }),
    };

    it('lists the registry actions with real ids, titles and attributes', async () => {
      const agent = new Agent(
        mockDefaultAgentConfig,
        {} as any,
        mockLogger,
        registry as any,
      );
      expect(await agent.listTools(credentials)).toEqual([
        {
          name: 'get-entity',
          id: 'catalog:get-entity',
          pluginId: 'catalog',
          title: 'Title get-entity',
          description: 'About get-entity',
          kind: 'action',
          attributes: { readOnly: true, destructive: false, idempotent: true },
        },
      ]);
      expect(await agent.getGrantedActionNames(credentials)).toEqual([
        'catalog:get-entity',
        'get-entity',
      ]);
    });

    it('applies the configured filter and runs only the enabled ids', async () => {
      const mockAgentType = {
        stream: jest.fn().mockResolvedValue(new ReadableStream()),
      };
      const agent = new Agent(
        {
          ...mockDefaultAgentConfig,
          actionFilter: { include: ['catalog:*'], attributes: {} },
        },
        mockAgentType as any,
        mockLogger,
        registry as any,
      );
      const tools = await agent.listTools(credentials);
      expect(tools.map(t => t.id)).toEqual([
        'catalog:get-entity',
        'catalog:unregister',
      ]);
      await agent.stream('Hi', 's', true, [], {
        credentials,
        enabledActions: ['catalog:unregister'],
      });
      expect(
        mockAgentType.stream.mock.calls[0][3].map((a: any) => a.id),
      ).toEqual(['catalog:unregister']);
    });
  });
  describe('sync', () => {
    it('should call agentType.sync with correct parameters', async () => {
      const mockAgentType = {
        stream: jest.fn().mockResolvedValue(new ReadableStream()),
        generate: jest.fn().mockResolvedValue({}),
      };
      const agent = new Agent(
        mockDefaultAgentConfig,
        mockAgentType,
        mockLogger,
        mockActionsRegistry,
      );
      const userMessage = 'Hello';
      const sessionId = 'session123';
      const userEntityRef: CompoundEntityRef = {
        kind: 'User',
        namespace: 'default',
        name: 'testuser',
      };
      const responseFormat = {
        test: 'dummy',
      };
      const options = {
        userEntityRef,
        credentials,
        resposeFormat: responseFormat,
      };

      await agent.generate(userMessage, sessionId, [], options);

      expect(mockAgentType.generate).toHaveBeenCalledWith(
        userMessage,
        sessionId,
        [],
        [],
        mockLogger,
        options,
      );
    });

    it('should handle errors from agentType.sync', async () => {
      const mockAgentType = {
        stream: jest.fn().mockResolvedValue(new ReadableStream()),
        generate: jest.fn().mockRejectedValue(new Error('Sync error')),
      };
      const agent = new Agent(
        mockDefaultAgentConfig,
        mockAgentType,
        mockLogger,
        mockActionsRegistry,
      );

      await expect(
        agent.generate('Hello', 'session123', [], { credentials }),
      ).rejects.toThrow('Sync error');
    });
  });

  describe('tool selection', () => {
    const registered = ['search-catalog', 'search-techdocs', 'other'].map(
      name => ({
        id: `plugin:${name}`,
        name,
        title: `Title ${name}`,
        description: `Description ${name}`,
        attributes: { destructive: false, idempotent: true, readOnly: true },
        schema: { input: {}, output: {} },
      }),
    );
    const actionsService = {
      list: jest.fn().mockResolvedValue({ actions: registered }),
      invoke: jest.fn(),
    } as any;
    const logger = mockServices.logger.mock();

    const makeAgent = (actions: string[]) => {
      const agentType = {
        stream: jest.fn().mockResolvedValue(new ReadableStream()),
        generate: jest.fn(),
      };
      const agent = new Agent(
        { ...mockDefaultAgentConfig, actions },
        agentType as any,
        logger,
        actionsService,
      );
      return { agent, agentType };
    };
    const offered = (agentType: { stream: jest.Mock }) =>
      agentType.stream.mock.calls[0][3].map((a: { name: string }) => a.name);

    it('lists the allowlisted tools with id, title, description and attributes', async () => {
      const { agent } = makeAgent(['search-catalog', 'search-techdocs']);

      await expect(agent.listTools(credentials)).resolves.toEqual([
        {
          name: 'search-catalog',
          id: 'plugin:search-catalog',
          pluginId: undefined,
          title: 'Title search-catalog',
          description: 'Description search-catalog',
          kind: 'action',
          attributes: { destructive: false, idempotent: true, readOnly: true },
        },
        {
          name: 'search-techdocs',
          id: 'plugin:search-techdocs',
          pluginId: undefined,
          title: 'Title search-techdocs',
          description: 'Description search-techdocs',
          kind: 'action',
          attributes: { destructive: false, idempotent: true, readOnly: true },
        },
      ]);
    });
    it('lists the configured peer agents as tools of kind agent', async () => {
      const agentType = { stream: jest.fn(), generate: jest.fn() };
      const agent = new Agent(
        {
          ...mockDefaultAgentConfig,
          actions: ['search-catalog'],
          peerAgents: ['helper'],
        },
        agentType as any,
        logger,
        actionsService,
      );
      const peer = (name: string) =>
        new PeerAgentTool(name, `About ${name}`, {} as any);
      const tools = await agent.listTools(credentials, [
        peer('helper'),
        peer('stranger'),
      ]);
      expect(tools.map(t => [t.kind, t.title])).toEqual([
        ['action', 'Title search-catalog'],
        ['agent', 'helper'],
      ]);
      expect(tools[1]).toMatchObject({
        name: 'query-agent-helper',
        description: 'About helper',
      });
      expect(agent.describeModel()).toBeUndefined();
    });

    it('omits and logs an allowlisted action that is not registered', async () => {
      const { agent } = makeAgent(['search-catalog', 'missing']);

      const tools = await agent.listTools(credentials);

      expect(tools.map(t => t.name)).toEqual(['search-catalog']);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining("'missing' matches no registered action"),
      );
    });

    it('offers only the enabled subset of the granted actions', async () => {
      const { agent, agentType } = makeAgent(['search-catalog', 'other']);

      await agent.stream('hi', 's', true, [], {
        credentials,
        enabledActions: ['other'],
      });

      expect(offered(agentType)).toEqual(['other']);
    });

    it('ignores an enabled action the allowlist does not grant', async () => {
      const { agent, agentType } = makeAgent(['search-catalog']);

      await agent.stream('hi', 's', true, [], {
        credentials,
        enabledActions: ['search-catalog', 'other'],
      });

      expect(offered(agentType)).toEqual(['search-catalog']);
    });

    it('offers every granted action when the field is absent', async () => {
      const { agent, agentType } = makeAgent(['search-catalog', 'other']);

      await agent.stream('hi', 's', true, [], { credentials });

      expect(offered(agentType)).toEqual(['search-catalog', 'other']);
    });

    it('offers no action for an empty selection and still runs', async () => {
      const { agent, agentType } = makeAgent(['search-catalog', 'other']);

      await agent.stream('hi', 's', true, [], {
        credentials,
        enabledActions: [],
      });

      expect(agentType.stream).toHaveBeenCalledTimes(1);
      expect(offered(agentType)).toEqual([]);
    });

    it('does not pass the selection on to the agent type', async () => {
      const { agent, agentType } = makeAgent(['other']);

      await agent.stream('hi', 's', true, [], {
        credentials,
        enabledActions: ['other'],
      });

      expect(agentType.stream.mock.calls[0][6]).toEqual({ credentials });
    });
  });
});
