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
});
