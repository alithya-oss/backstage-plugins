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
  AgentStreamEvent,
  ToolResultBlock,
  contentBlockFromData,
} from '@strands-agents/sdk';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { StrandsEventMapper } from './mapper';
import text from './__fixtures__/text.json';
import tool from './__fixtures__/tool.json';
import cancel from './__fixtures__/cancel.json';

type Recorded = { type: string; [key: string]: any };

/** The fixtures hold the JSON form of the events; the SDK streams class instances. */
function revive(recorded: Recorded[]): AgentStreamEvent[] {
  return recorded.map(event => {
    if (event.type === 'contentBlockEvent') {
      return {
        ...event,
        contentBlock: contentBlockFromData(event.contentBlock),
      };
    }
    if (event.type === 'toolResultEvent') {
      return { ...event, result: ToolResultBlock.fromJSON(event.result) };
    }
    return event;
  }) as unknown as AgentStreamEvent[];
}

function run(
  recorded: Recorded[],
  mapper = new StrandsEventMapper('s1', 'm1'),
): ChatEvent[] {
  return [mapper.start(), ...revive(recorded).flatMap(e => mapper.map(e))];
}

describe('StrandsEventMapper', () => {
  it('maps a text turn: response first, text deltas, then done', () => {
    expect(run(text as Recorded[])).toEqual([
      { type: 'ResponseEvent', sessionId: 's1' },
      { type: 'ChunkEvent', token: 'Hel' },
      { type: 'ChunkEvent', token: 'lo' },
      { type: 'DoneEvent', finishReason: 'stop', messageId: 'm1' },
    ]);
  });

  it('maps a tool call to its event with input, then its result', () => {
    const events = run(tool as Recorded[]);

    expect(events.filter(e => e.type !== 'ChunkEvent')).toEqual([
      { type: 'ResponseEvent', sessionId: 's1' },
      { type: 'ToolEvent', id: 't1', name: 'echo', input: '{"q":"x"}' },
      { type: 'ToolResultEvent', id: 't1', output: 'echo:x', isError: false },
      { type: 'DoneEvent', finishReason: 'stop', messageId: 'm1' },
    ]);
  });

  it('maps a cancelled run to a cancelled done event', () => {
    expect(run(cancel as Recorded[]).at(-1)).toEqual({
      type: 'DoneEvent',
      finishReason: 'cancelled',
      messageId: 'm1',
    });
  });

  it('maps reasoning deltas and drops signatures', () => {
    const mapper = new StrandsEventMapper('s1');
    const delta = (d: unknown) =>
      mapper.map({
        type: 'modelStreamUpdateEvent',
        event: { type: 'modelContentBlockDeltaEvent', delta: d },
      } as any);

    expect(delta({ type: 'reasoningContentDelta', text: 'hm' })).toEqual([
      { type: 'ReasoningEvent', token: 'hm' },
    ]);
    expect(
      delta({ type: 'reasoningContentDelta', signature: 'secret-sig' }),
    ).toEqual([]);
  });

  it('separates the text of two model calls by a paragraph break', () => {
    const mapper = new StrandsEventMapper('s1');
    const chunk = (t: string) =>
      mapper.map({
        type: 'modelStreamUpdateEvent',
        event: {
          type: 'modelContentBlockDeltaEvent',
          delta: { type: 'textDelta', text: t },
        },
      } as any);
    const endCall = () => mapper.map({ type: 'afterModelCallEvent' } as any);

    expect(chunk('one')).toEqual([{ type: 'ChunkEvent', token: 'one' }]);
    endCall();
    endCall(); // a call without text adds no extra break
    expect(chunk('two')).toEqual([{ type: 'ChunkEvent', token: '\n\ntwo' }]);
  });

  it('reports a failed tool result and renders JSON content as text', () => {
    const mapper = new StrandsEventMapper('s1');
    const result = ToolResultBlock.fromJSON({
      toolResult: {
        toolUseId: 't9',
        status: 'error',
        content: [{ json: { reason: 'nope' } }],
      },
    });

    expect(mapper.map({ type: 'toolResultEvent', result } as any)).toEqual([
      {
        type: 'ToolResultEvent',
        id: 't9',
        output: '{"reason":"nope"}',
        isError: true,
      },
    ]);
  });

  it('maps an approval interrupt to a request and a paused run to an approval stop', () => {
    const mapper = new StrandsEventMapper('s1', 'm1');
    const reason = {
      kind: 'approval',
      toolCallId: 't1',
      action: 'scaffolder:run',
      name: 'run',
      input: { q: 'x' },
      expiresAt: '2030-01-01T00:00:00.000Z',
    };

    expect(
      mapper.map({
        type: 'interruptEvent',
        interrupt: { id: 'i1', name: 'approval', reason },
      } as any),
    ).toEqual([
      {
        type: 'ApprovalRequestEvent',
        approvalId: 'i1',
        toolCallId: 't1',
        name: 'run',
        input: '{"q":"x"}',
        expiresAt: '2030-01-01T00:00:00.000Z',
      },
    ]);
    // An interrupt of another kind is not shown to the user.
    expect(
      mapper.map({
        type: 'interruptEvent',
        interrupt: { id: 'i2', name: 'other', reason: { kind: 'other' } },
      } as any),
    ).toEqual([]);
    expect(
      mapper.map({
        type: 'agentResultEvent',
        result: { stopReason: 'interrupt' },
      } as any),
    ).toEqual([
      { type: 'DoneEvent', finishReason: 'approval', messageId: 'm1' },
    ]);
  });
});
