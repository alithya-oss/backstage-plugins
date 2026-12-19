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

import text from './__fixtures__/text.json';
import tool from './__fixtures__/tool.json';
import interrupt from './__fixtures__/interrupt.json';
import resume from './__fixtures__/resume.json';
import cancel from './__fixtures__/cancel.json';

type Recorded = { type: string; [key: string]: any };

const result = (events: Recorded[]) =>
  events.find(e => e.type === 'agentResultEvent')?.result;

/**
 * The recorded SDK event sequences (task 1.3) that the event mapper is built
 * against. If a new SDK version changes these shapes, re-record them.
 */
describe('recorded Strands SDK event sequences', () => {
  it('records a text turn ending with endTurn and text deltas', () => {
    const deltas = (text as Recorded[])
      .filter(e => e.type === 'modelStreamUpdateEvent')
      .map(e => e.event)
      .filter(e => e.type === 'modelContentBlockDeltaEvent');

    expect(deltas.map(e => e.delta)).toEqual([
      { type: 'textDelta', text: 'Hel' },
      { type: 'textDelta', text: 'lo' },
    ]);
    expect(result(text as Recorded[]).stopReason).toBe('endTurn');
  });

  it('records a tool call as beforeToolCall, afterToolCall and toolResult', () => {
    const types = (tool as Recorded[]).map(e => e.type);

    expect(types.indexOf('beforeToolCallEvent')).toBeLessThan(
      types.indexOf('toolResultEvent'),
    );
    expect(
      (tool as Recorded[]).find(e => e.type === 'toolResultEvent')?.result,
    ).toEqual({
      toolResult: {
        toolUseId: 't1',
        status: 'success',
        content: [{ text: 'echo:x' }],
      },
    });
    expect(result(tool as Recorded[]).stopReason).toBe('endTurn');
  });

  it('records an interrupt as interruptEvent and the interrupt stop reason', () => {
    const event = (interrupt as Recorded[]).find(
      e => e.type === 'interruptEvent',
    );

    expect(event?.interrupt).toEqual({
      id: 'hook:beforeToolCall:t1:approval',
      name: 'approval',
      reason: { kind: 'approval', toolCallId: 't1' },
      source: 'hook',
    });
    expect(result(interrupt as Recorded[]).stopReason).toBe('interrupt');
    expect(
      (interrupt as Recorded[]).some(e => e.type === 'beforeToolCallEvent'),
    ).toBe(false);
  });

  it('records a resume that starts at the paused tool call', () => {
    const types = (resume as Recorded[]).map(e => e.type);

    expect(types.slice(0, 2)).toEqual([
      'beforeInvocationEvent',
      'beforeToolsEvent',
    ]);
    expect(types).toContain('beforeToolCallEvent');
  });

  it('records a cancel as the cancelled stop reason', () => {
    expect(result(cancel as Recorded[]).stopReason).toBe('cancelled');
  });
});
