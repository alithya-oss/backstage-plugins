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
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { createPromptModifier } from './modifier';

describe('createPromptModifier', () => {
  it('keeps the system message, trims old turns and drops a cancelled human message', async () => {
    const system = new SystemMessage('system');
    const old = new HumanMessage('old question '.repeat(40));
    const oldAnswer = new AIMessage('old answer '.repeat(40));
    const cancelled = new HumanMessage('cancelled');
    const latest = new HumanMessage('latest');

    // 3 + 23 per message, plus the encoded content of each message
    const trimmedOld = await createPromptModifier(120)({
      messages: [system, old, oldAnswer, latest],
    });
    expect(trimmedOld).toEqual([system, latest]);

    const all = await createPromptModifier(10000)({
      messages: [system, old, oldAnswer, cancelled, latest],
    });
    expect(all).toEqual([system, old, oldAnswer, latest]);

    const untouched = await createPromptModifier(10000)({
      messages: [system, old, oldAnswer, latest],
    });
    expect(untouched).toHaveLength(4);
  });

  it('adds the run context to the system message for this call only', async () => {
    const system = new SystemMessage('system');
    const human = new HumanMessage('question');
    const input = [system, human];

    const merged = await createPromptModifier(
      10000,
      'CTX',
    )({ messages: input });
    expect(merged).toHaveLength(2);
    expect(merged[0]).toBeInstanceOf(SystemMessage);
    expect(merged[0].content).toBe('system\n\nCTX');
    expect(merged[1].content).toBe('question');
    // the state is not mutated
    expect(input).toEqual([new SystemMessage('system'), human]);
    expect(system.content).toBe('system');

    const prepended = await createPromptModifier(
      undefined,
      'CTX',
    )({
      messages: [human],
    });
    expect(prepended.map(m => m.content)).toEqual(['CTX', 'question']);

    const absent = await createPromptModifier(undefined)({ messages: input });
    expect(absent).toEqual(input);
  });

  it('does not count the run context against maxTokens and still drops a cancelled message', async () => {
    const system = new SystemMessage('system');
    const cancelled = new HumanMessage('cancelled');
    const latest = new HumanMessage('latest');

    const result = await createPromptModifier(
      200,
      'CTX '.repeat(2000),
    )({ messages: [system, cancelled, latest] });

    expect(result).toHaveLength(2);
    expect(result[0].content).toContain('CTX CTX');
    expect(result[1].content).toBe('latest');
  });
});
