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
// langfuse-langchain loads an ESM dynamic import that crashes the jest worker
jest.mock('langfuse-langchain', () => ({ CallbackHandler: jest.fn() }));

import { MemorySaver } from '@langchain/langgraph';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import {
  LangGraphReactAgentType,
  parseFollowUps,
} from './LangGraphReactAgentType';
import { LangGraphAgentConfig } from './config';

function makeAgent(model: Partial<LangGraphAgentConfig>) {
  return new LangGraphReactAgentType(
    {} as any,
    {} as any,
    [],
    new MemorySaver(),
    { messagesMaxTokens: 100, ...model },
    { memory: 'in-memory', recursionLimit: 25 },
    {},
  );
}

describe('LangGraphReactAgentType model status', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);
  });
  afterEach(() => jest.restoreAllMocks());

  it('describes each provider without credentials', () => {
    const openai = makeAgent({
      openai: {
        apiKey: 'sk-secret',
        modelName: 'gpt-x',
        baseUrl: 'https://user:pw@llm.example.com/v1/?token=abc#frag',
      },
    }).describeModel();
    expect(openai).toEqual({
      provider: 'openai',
      modelId: 'gpt-x',
      baseUrl: 'https://llm.example.com/v1',
      status: 'configured',
    });
    expect(JSON.stringify(openai)).not.toMatch(/sk-secret|pw|token/);

    expect(
      makeAgent({
        ollama: { model: 'llama3', baseUrl: 'http://localhost:11434' },
      }).describeModel(),
    ).toEqual({
      provider: 'ollama',
      modelId: 'llama3',
      baseUrl: 'http://localhost:11434',
      status: 'configured',
    });
    expect(
      makeAgent({
        bedrock: {
          modelId: 'model-1',
          region: 'eu-west-1',
          profile: 'secret-profile',
        },
      }).describeModel(),
    ).toEqual({
      provider: 'bedrock',
      modelId: 'model-1',
      region: 'eu-west-1',
      status: 'configured',
    });
  });

  it('checks ollama and openai services and reports a generic failure', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
    const ollama = await makeAgent({
      ollama: { model: 'llama3', baseUrl: 'http://localhost:11434/' },
    }).checkModel(new AbortController().signal);
    expect(ollama.status).toBe('connected');
    expect(ollama.checkedAt).toBeDefined();
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:11434/api/tags');

    fetchMock.mockResolvedValueOnce({ ok: false, status: 401 });
    const openai = makeAgent({ openai: { apiKey: 'sk-secret' } });
    const rejected = await openai.checkModel(new AbortController().signal);
    expect(fetchMock.mock.calls[1][0]).toBe('https://api.openai.com/v1/models');
    expect(fetchMock.mock.calls[1][1].headers).toEqual({
      Authorization: 'Bearer sk-secret',
    });
    expect(rejected.status).toBe('unreachable');

    fetchMock.mockRejectedValueOnce(new Error('connect ECONNREFUSED 10.0.0.1'));
    const failed = await openai.checkModel(new AbortController().signal);
    expect(failed.status).toBe('unreachable');
    expect(JSON.stringify(failed)).not.toMatch(/sk-secret|ECONNREFUSED|10\.0/);
  });

  it('makes no outbound call for bedrock', async () => {
    const result = await makeAgent({
      bedrock: { modelId: 'model-1', region: 'eu-west-1' },
    }).checkModel(new AbortController().signal);
    expect(result.status).toBe('configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('LangGraphReactAgentType run context', () => {
  afterEach(() => jest.restoreAllMocks());

  async function run(messagesMaxTokens: number, runContext?: string) {
    const createAgent = jest.spyOn(
      LangGraphReactAgentType.prototype as any,
      'createAgent',
    );
    const saver = new MemorySaver();
    const agent = new LangGraphReactAgentType(
      new FakeListChatModel({ responses: ['ok'] }),
      {} as any,
      [],
      saver,
      { messagesMaxTokens },
      { memory: 'in-memory', recursionLimit: 25 },
      { prompt: 'You are {username}' },
    );
    const reader = (
      await agent.stream('hi', 'thread-ctx', true, [], [], {} as any, {
        credentials: {} as any,
        ...(runContext && { runContext }),
      })
    ).getReader();
    while (!(await reader.read()).done);
    const checkpoint = await saver.getTuple({
      configurable: { thread_id: 'thread-ctx' },
    });
    const prompt = (createAgent.mock.calls[0][1] as any).prompt;
    createAgent.mockRestore();
    return {
      prompt,
      checkpoint: JSON.stringify(checkpoint?.checkpoint),
    };
  }

  it('sets the prompt only with messagesMaxTokens or a run context, and never stores the context', async () => {
    expect((await run(0)).prompt).toBeUndefined();
    expect((await run(1000)).prompt).toBeInstanceOf(Function);

    const { prompt, checkpoint } = await run(0, 'RUN CONTEXT');
    const shown = await prompt({
      messages: [new SystemMessage('system'), new HumanMessage('hi')],
    });
    expect(shown[0].content).toBe('system\n\nRUN CONTEXT');
    expect(checkpoint).toContain('hi');
    expect(checkpoint).not.toContain('RUN CONTEXT');
  });
});

describe('LangGraphReactAgentType agent', () => {
  it('streams and generates through the react agent with a checkpointer', async () => {
    const agent = new LangGraphReactAgentType(
      new FakeListChatModel({ responses: ['first answer'] }),
      {} as any,
      [],
      new MemorySaver(),
      { messagesMaxTokens: 1000 },
      { memory: 'in-memory', recursionLimit: 25 },
      { prompt: 'You are {username}' },
    );
    const credentials = {} as any;

    const reader = (
      await agent.stream('hi', 'thread-1', true, [], [], {} as any, {
        credentials,
      })
    ).getReader();
    const events = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      events.push(value);
    }
    expect(events[0]).toEqual({ type: 'ResponseEvent', sessionId: 'thread-1' });
    expect(
      events
        .filter(e => e.type === 'ChunkEvent')
        .map(e => (e as any).token)
        .join(''),
    ).toContain('first answer');

    const result = await agent.generate(
      'again',
      'thread-2',
      [],
      [],
      { error: jest.fn() } as any,
      { credentials },
    );
    expect(result.output).toBe('first answer');
  });
});

describe('LangGraphReactAgentType follow-ups', () => {
  it('asks the follow-up model for suggestions, capped and parsed from the answer', async () => {
    const asked: (string | undefined)[] = [];
    const agent = new LangGraphReactAgentType(
      {} as any,
      {} as any,
      [],
      new MemorySaver(),
      { messagesMaxTokens: 100 },
      { memory: 'in-memory', recursionLimit: 25 },
      {
        followUpModel: model => {
          asked.push(model);
          return new FakeListChatModel({
            responses: ['Sure: ["What next?", "Why?", " ", "How?", "More?"]'],
          });
        },
      },
    );
    const suggestions = await agent.suggestFollowUps(
      { userMessage: 'hi', reply: 'hello' },
      { model: 'small', count: 3, signal: new AbortController().signal },
    );
    expect(suggestions).toEqual(['What next?', 'Why?', 'How?']);
    expect(asked).toEqual(['small']);
  });

  it('reads one suggestion per line when the answer is not JSON', () => {
    expect(parseFollowUps('- First?\n2. Second?\n\nThird?', 2)).toEqual([
      'First?',
      'Second?',
    ]);
  });
});
