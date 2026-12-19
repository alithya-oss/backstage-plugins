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

import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ActionsServiceAction } from '@backstage/backend-plugin-api/alpha';
import { PeerAgentToolInstance } from '@alithya-oss/backstage-plugins-aws-genai-node';
import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod/v3';
import { createActionTools } from './actions';
import { createPeerAgentTools } from './peerAgents';
import { createToolkitTools } from './toolkit';

const action = (
  id: string,
  attributes: Partial<ActionsServiceAction['attributes']> = {},
): ActionsServiceAction => ({
  id,
  pluginId: 'catalog',
  name: id.split(':')[1],
  title: id,
  description: `Does ${id}`,
  schema: {
    input: { type: 'object', properties: { q: { type: 'string' } } },
    output: {},
  },
  attributes: {
    readOnly: true,
    destructive: false,
    idempotent: true,
    ...attributes,
  },
});

const approval = { required: [], destructive: 'require', timeoutMinutes: 30 };

describe('tools', () => {
  it('runs registry actions under the credentials of each caller', async () => {
    const invoke = jest.fn(async ({ credentials }: any) => ({
      output: { as: credentials.principal.userEntityRef },
    }));
    const actions = { invoke, list: jest.fn() } as any;
    const build = (user: string) =>
      createActionTools({
        actions,
        agentActions: [action('catalog:get')],
        credentials: mockCredentials.user(user),
        approval: approval as any,
      })[0] as any;

    const [a, b] = [build('user:default/ada'), build('user:default/bob')];
    const [ra, rb] = await Promise.all([
      a.invoke({ q: 'x' }),
      b.invoke({ q: 'y' }),
    ]);

    expect(a.name).toBe('get');
    expect(a.description).toBe('Does catalog:get');
    expect(ra).toEqual({ output: { as: 'user:default/ada' } });
    expect(rb).toEqual({ output: { as: 'user:default/bob' } });
    expect(invoke).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'catalog:get', input: { q: 'x' } }),
    );
  });

  it('refuses an action that needs approval without running it', async () => {
    const invoke = jest.fn();
    const [tool] = createActionTools({
      actions: { invoke } as any,
      agentActions: [action('catalog:delete', { destructive: true })],
      credentials: mockCredentials.user(),
      approval: approval as any,
    }) as any[];

    await expect(tool.invoke({})).rejects.toThrow(/Approval is required/);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('exposes a peer agent as a tool with a single query input', async () => {
    const invoke = jest.fn(async (q: string) => ({ answer: `re: ${q}` }));
    const peer = {
      getName: () => 'query-agent-helper',
      getDescription: () => 'Asks the helper',
      invoke,
    } as unknown as PeerAgentToolInstance;

    const [tool] = createPeerAgentTools([peer]) as any[];

    expect(tool.name).toBe('query-agent-helper');
    expect(tool.toolSpec.inputSchema).toMatchObject({
      properties: { query: { type: 'string' } },
      required: ['query'],
    });
    expect(await tool.invoke({ query: 'hi' })).toEqual({ answer: 're: hi' });
    await expect(tool.invoke({ query: 3 })).rejects.toThrow(/string/);
  });

  it('converts toolkit tools, passing credentials, and skips unconvertible ones', async () => {
    const credentials = mockCredentials.user();
    const seen: unknown[] = [];
    const search = new DynamicStructuredTool({
      name: 'search',
      description: 'Searches',
      schema: z.object({ q: z.string() }),
      func: async (input, _run, config) => {
        seen.push(config?.configurable?.credentials);
        return `found ${input.q}`;
      },
    });
    const broken = new DynamicStructuredTool({
      name: 'broken',
      description: 'Takes a bare string',
      schema: z.string() as any,
      func: async () => 'x',
    });
    const logger = mockServices.logger.mock();

    const tools = createToolkitTools({
      tools: [search, broken] as any[],
      credentials,
      logger,
    }) as any[];

    expect(tools.map(t => t.name)).toEqual(['search']);
    expect(tools[0].toolSpec.inputSchema).toMatchObject({
      properties: { q: { type: 'string' } },
    });
    expect(await tools[0].invoke({ q: 'cats' })).toBe('found cats');
    expect(seen).toEqual([credentials]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/'broken'.*not an object schema/),
    );
  });
});
