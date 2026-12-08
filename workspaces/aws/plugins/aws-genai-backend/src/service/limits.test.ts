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
import { readChatLimits } from '../config/config';
import { forFeatures, readFeatures, truncateOutput } from './limits';

describe('chat limits', () => {
  it('truncates on a byte budget without splitting a character', () => {
    expect(truncateOutput('short', 10)).toBe('short');
    expect(truncateOutput('abcdef', 3)).toBe('abc\n… [output truncated]');
    // 'é' is two bytes; a cut through it drops the half character.
    expect(truncateOutput('aéb', 2)).toBe('a\n… [output truncated]');
  });

  it('reads the configured limits, defaults and rejects invalid values', () => {
    expect(readChatLimits(new ConfigReader({}))).toEqual({
      maxToolOutputBytes: 65536,
      maxReasoningChars: 16000,
    });
    expect(
      readChatLimits(
        new ConfigReader({
          genai: { chat: { maxToolOutputBytes: 10, maxReasoningChars: 5 } },
        }),
      ),
    ).toEqual({ maxToolOutputBytes: 10, maxReasoningChars: 5 });
    expect(() =>
      readChatLimits(
        new ConfigReader({ genai: { chat: { maxToolOutputBytes: 0 } } }),
      ),
    ).toThrow(/positive whole number/);
  });

  it('shows a client only the events it opted into', () => {
    const none = readFeatures({});
    expect(
      forFeatures(
        { type: 'ToolEvent', id: 'c1', name: 'a', input: '{}' },
        none,
      ),
    ).toEqual({ type: 'ToolEvent', name: 'a', input: '{}' });
    expect(
      forFeatures(
        { type: 'DoneEvent', finishReason: 'stop', messageId: 'm' },
        none,
      ),
    ).toBeUndefined();
    expect(forFeatures({ type: 'ReasoningEvent', token: 't' }, none)).toBe(
      undefined,
    );
    const source = {
      type: 'SourceEvent',
      id: 's1',
      kind: 'web',
      title: 'T',
    } as const;
    expect(forFeatures(source, none)).toBeUndefined();
    expect(forFeatures(source, readFeatures({ features: ['sources'] }))).toBe(
      source,
    );
    const legacy = readFeatures({ toolResults: true });
    expect(
      forFeatures(
        { type: 'ToolResultEvent', id: 'c1', output: 'o', isError: false },
        legacy,
      ),
    ).toBeDefined();
    expect(
      [...readFeatures({ features: ['reasoning', 1, 'x'] as any })].sort(),
    ).toEqual(['reasoning', 'x']);
  });
});
