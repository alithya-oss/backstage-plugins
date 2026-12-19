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

import { createBackendPlugin } from '@backstage/backend-plugin-api';
import { startTestBackend } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { JsonValue } from '@backstage/types';
import {
  AgentTypeExtensionPoint,
  AgentTypeFactory,
  agentTypeExtensionPoint,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import strandsModule from './index';

async function register(): Promise<AgentTypeFactory[]> {
  const factories: AgentTypeFactory[] = [];
  const point: AgentTypeExtensionPoint = {
    addAgentType: factory => factories.push(factory),
  };
  const host = createBackendPlugin({
    pluginId: 'aws-genai',
    register(reg) {
      reg.registerExtensionPoint(agentTypeExtensionPoint, point);
      reg.registerInit({ deps: {}, async init() {} });
    },
  });
  const backend = await startTestBackend({ features: [host, strandsModule] });
  await backend.stop();
  return factories;
}

const agent = (name: string, strands: unknown) => ({
  name,
  description: '',
  prompt: '',
  type: 'strands',
  tools: [],
  actions: [],
  peerAgents: [],
  config: new ConfigReader({ strands: strands as JsonValue }),
});

describe('genAiPluginForBackstageModuleStrandsAgent', () => {
  it('registers the strands type and rejects an invalid agent naming it', async () => {
    const factories = await register();

    expect(factories).toHaveLength(1);
    expect(factories[0].getTypeName()).toBe('strands');
    await expect(
      factories[0].create(
        agent('broken', { model: { provider: 'ollama' } }),
        [],
      ),
    ).rejects.toThrow(/genai\.agents\.broken\.strands\.model\.provider/);
  });

  it('creates an in-process Bedrock agent that describes its model', async () => {
    const [factory] = await register();

    const created = await factory.create(
      agent('support', {
        model: {
          provider: 'bedrock',
          bedrock: { region: 'eu-west-1', modelId: 'm1' },
        },
      }),
      [],
    );

    expect(created.describeModel?.()).toEqual({
      provider: 'bedrock',
      modelId: 'm1',
      region: 'eu-west-1',
      status: 'configured',
    });
  });

  it('creates an Open Responses agent whose description never carries the key', async () => {
    const [factory] = await register();
    const apiKey = 'sk-test-key-123';

    const created = await factory.create(
      agent('gateway', {
        model: {
          provider: 'open-responses',
          openResponses: {
            apiKey,
            modelId: 'gpt-x',
            baseUrl: 'https://gateway.example.com/v1',
          },
        },
      }),
      [],
    );

    expect(created.describeModel?.()).toEqual({
      provider: 'open-responses',
      modelId: 'gpt-x',
      status: 'configured',
    });
    expect(JSON.stringify(created.describeModel?.())).not.toContain(apiKey);
    await expect(
      factory.create(
        agent('nokey', {
          model: {
            provider: 'open-responses',
            openResponses: { modelId: 'gpt-x' },
          },
        }),
        [],
      ),
    ).rejects.toThrow(
      /genai\.agents\.nokey\.strands\.model\.openResponses\.apiKey/,
    );
  });

  it('creates an AgentCore Runtime agent and refuses tools and peer agents on it', async () => {
    const [factory] = await register();
    const arn = 'arn:aws:bedrock-agentcore:eu-west-1:123456789012:runtime/a1';
    const strands = {
      runtime: { type: 'agentcore', agentcore: { runtimeArn: arn } },
    };

    const created = await factory.create(agent('remote', strands), []);

    expect(created.describeModel?.()).toMatchObject({
      provider: 'agentcore',
      modelId: arn,
    });
    expect(created.getPendingApprovals).toBeUndefined();
    await expect(
      factory.create({ ...agent('remote', strands), peerAgents: ['x'] }, []),
    ).rejects.toThrow(/genai\.agents\.remote\.peerAgents/);
  });
});
