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

import { ConfigReader } from '@backstage/config';
import { JsonValue } from '@backstage/types';
import { readStrandsAgentConfig } from './config';

const bedrock = { region: 'us-west-2', modelId: 'anthropic.claude-sonnet-4' };
const read = (strands: unknown, name = 'support') =>
  readStrandsAgentConfig(
    name,
    new ConfigReader({ strands: strands as JsonValue }),
  );

describe('readStrandsAgentConfig', () => {
  it('reads a valid configuration and applies defaults', () => {
    expect(read({ model: { provider: 'bedrock', bedrock } })).toEqual({
      model: { provider: 'bedrock', ...bedrock },
      state: { type: 'database' },
      runtime: { type: 'in-process' },
      approval: { required: [], destructive: 'require', timeoutMinutes: 30 },
      tracing: { enabled: false },
    });

    const full = read({
      model: {
        provider: 'open-responses',
        openResponses: {
          apiKey: 'k',
          modelId: 'gpt',
          baseUrl: 'http://gw',
          maxTokens: 100,
          temperature: 0.2,
          topP: 0.9,
        },
      },
      state: {
        type: 'session-manager',
        sessionManager: { storage: 's3', s3: { bucket: 'b', prefix: 'p' } },
      },
      approval: {
        required: ['scaffolder:*'],
        destructive: 'skip',
        timeoutMinutes: 5,
      },
      tracing: { enabled: true },
    });
    expect(full.model).toMatchObject({
      provider: 'open-responses',
      baseUrl: 'http://gw',
      maxTokens: 100,
    });
    expect(full.state).toEqual({
      type: 'session-manager',
      storage: { type: 's3', bucket: 'b', prefix: 'p' },
    });
    expect(full.approval).toEqual({
      required: ['scaffolder:*'],
      destructive: 'skip',
      timeoutMinutes: 5,
    });
    expect(full.tracing.enabled).toBe(true);

    expect(
      read({
        model: { provider: 'bedrock', bedrock },
        state: {
          type: 'session-manager',
          sessionManager: { storage: 'file', file: { directory: '/tmp/s' } },
        },
      }).state,
    ).toEqual({
      type: 'session-manager',
      storage: { type: 'file', directory: '/tmp/s' },
    });
  });

  it('accepts an agentcore agent without a model', () => {
    const config = read({
      runtime: { type: 'agentcore', agentcore: { runtimeArn: 'arn:x' } },
    });
    expect(config.model).toBeUndefined();
    expect(config.runtime).toMatchObject({
      type: 'agentcore',
      runtimeArn: 'arn:x',
    });
  });

  it('rejects an invalid configuration naming the agent and the key', () => {
    const model = { provider: 'bedrock', bedrock };
    const cases: Array<[unknown, RegExp]> = [
      [undefined, /genai\.agents\.support\.strands: is required/],
      [{}, /genai\.agents\.support\.strands\.model: is required/],
      [
        { model: { provider: 'ollama' } },
        /strands\.model\.provider: must be one of bedrock, open-responses, got 'ollama'/,
      ],
      [{ model: {} }, /strands\.model\.provider: is required/],
      [
        { model: { provider: 'bedrock' } },
        /strands\.model\.bedrock: is required/,
      ],
      [
        { model: { provider: 'bedrock', bedrock: { region: 'r' } } },
        /strands\.model\.bedrock\.modelId: is required/,
      ],
      [
        {
          model: {
            provider: 'open-responses',
            openResponses: { modelId: 'm' },
          },
        },
        /strands\.model\.openResponses\.apiKey: is required/,
      ],
      [
        { model: { provider: 'bedrock', bedrock: { ...bedrock, topP: 2 } } },
        /strands\.model\.bedrock\.topP: must be between 0 and 1/,
      ],
      [
        { model, state: { type: 'redis' } },
        /strands\.state\.type: must be one of database, session-manager/,
      ],
      [
        { model, state: { type: 'session-manager' } },
        /strands\.state\.sessionManager: is required/,
      ],
      [
        {
          model,
          state: { type: 'session-manager', sessionManager: { storage: 's3' } },
        },
        /strands\.state\.sessionManager\.s3: is required/,
      ],
      [
        { model, runtime: { type: 'agentcore' } },
        /strands\.runtime\.agentcore: is required/,
      ],
      [
        { model, approval: { destructive: 'ask' } },
        /strands\.approval\.destructive: must be one of require, skip/,
      ],
      [
        { model, approval: { timeoutMinutes: 0 } },
        /strands\.approval\.timeoutMinutes: must be greater than 0/,
      ],
    ];
    for (const [strands, message] of cases) {
      expect(() => read(strands)).toThrow(message);
    }
  });

  it('rejects an incompatible runtime and state combination', () => {
    expect(() =>
      read({
        state: { type: 'database' },
        runtime: { type: 'agentcore', agentcore: { runtimeArn: 'arn:x' } },
      }),
    ).toThrow(
      /genai\.agents\.support\.strands\.state: is not allowed when runtime\.type is agentcore/,
    );
  });
});
