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
import { readLangGraphAgentConfig } from './config';

function read(langgraph: Record<string, unknown>) {
  return readLangGraphAgentConfig(
    new ConfigReader({ langgraph: { messagesMaxTokens: 1000, ...langgraph } }),
  );
}

function readApproval(agent: Record<string, unknown>) {
  return readLangGraphAgentConfig(
    new ConfigReader({ ...agent, langgraph: { messagesMaxTokens: 1000 } }),
  ).approval;
}
const claude = { modelId: 'anthropic.claude-sonnet-4', region: 'us-west-2' };

describe('readLangGraphAgentConfig reasoning', () => {
  it('reads an enabled setup for each provider and leaves it off by default', () => {
    expect(read({ bedrock: claude }).reasoning).toBeUndefined();
    expect(
      read({
        bedrock: claude,
        maxTokens: 8000,
        reasoning: { enabled: true, budgetTokens: 4000 },
      }).reasoning,
    ).toEqual({ enabled: true, budgetTokens: 4000, effort: undefined });
    expect(
      read({
        openai: { apiKey: 'k' },
        reasoning: { enabled: true, effort: 'low' },
      }).reasoning?.effort,
    ).toBe('low');
    expect(
      read({
        ollama: { model: 'm', baseUrl: 'http://x' },
        reasoning: { enabled: true },
      }).reasoning?.enabled,
    ).toBe(true);
  });

  it('rejects combinations the provider cannot honour at startup', () => {
    const on = { enabled: true };
    expect(() =>
      read({
        bedrock: { ...claude, modelId: 'amazon.nova-pro' },
        reasoning: on,
      }),
    ).toThrow(/only supported for Claude/);
    expect(() => read({ bedrock: claude, reasoning: on })).toThrow(
      /maxTokens must be set/,
    );
    expect(() =>
      read({
        bedrock: claude,
        maxTokens: 4000,
        reasoning: { ...on, budgetTokens: 4000 },
      }),
    ).toThrow(/greater than reasoning.budgetTokens/);
    expect(() =>
      read({
        bedrock: claude,
        maxTokens: 8000,
        temperature: 0.2,
        reasoning: on,
      }),
    ).toThrow(/temperature must be 1/);
    expect(() =>
      read({
        bedrock: claude,
        maxTokens: 8000,
        reasoning: { ...on, budgetTokens: 100 },
      }),
    ).toThrow(/at least 1024/);
    expect(() =>
      read({
        openai: { apiKey: 'k' },
        reasoning: { ...on, budgetTokens: 2000 },
      }),
    ).toThrow(/not supported for OpenAI/);
    expect(() =>
      read({
        ollama: { model: 'm', baseUrl: 'http://x' },
        reasoning: { ...on, effort: 'high' },
      }),
    ).toThrow(/not supported for Ollama/);
    expect(() =>
      read({ openai: { apiKey: 'k' }, reasoning: { ...on, effort: 'max' } }),
    ).toThrow(/effort must be one of/);
  });
});
describe('readLangGraphAgentConfig approval', () => {
  it('gates destructive actions after 30 minutes by default, and reads the tools.approval block', () => {
    const defaults = {
      required: [],
      destructive: 'require',
      timeoutMinutes: 30,
    };
    expect(readApproval({})).toEqual(defaults);
    // A list of toolkit tools has no approval setting.
    expect(readApproval({ tools: ['agent:other'] })).toEqual(defaults);
    expect(
      readApproval({
        tools: {
          include: ['scaffolder:*'],
          approval: {
            required: ['scaffolder:*'],
            destructive: 'skip',
            timeoutMinutes: 5,
          },
        },
      }),
    ).toEqual({
      required: ['scaffolder:*'],
      destructive: 'skip',
      timeoutMinutes: 5,
    });
  });
  it('rejects a setup it cannot honour at startup', () => {
    expect(() =>
      readApproval({ tools: { approval: { destructive: 'ask' } } }),
    ).toThrow(/destructive must be/);
    expect(() =>
      readApproval({ tools: { approval: { timeoutMinutes: 0 } } }),
    ).toThrow(/timeoutMinutes must be greater than 0/);
  });
});
