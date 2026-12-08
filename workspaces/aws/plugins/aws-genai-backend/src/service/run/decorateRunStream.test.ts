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
import type { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import type { Agent } from '../../agent/Agent';
import { ApprovalAudit } from '../approvalAudit';
import { decorateRunStream } from './decorateRunStream';
import type { RunPlan } from './RunPlanner';

async function drain(stream: ReadableStream<ChatEvent>) {
  const reader = stream.getReader();
  const out: ChatEvent[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out;
    out.push(value);
  }
}

describe('decorateRunStream', () => {
  it('finds sources in the full output, then cuts the output, then resolves each tool name once', async () => {
    const results = [
      { title: 'First', url: 'https://example.com/first' },
      { title: 'Second', url: 'https://example.com/second' },
    ];
    const output = JSON.stringify(results);
    const agent = {
      listTools: jest
        .fn()
        .mockResolvedValue([
          { kind: 'action', name: 'lookup', id: 'search:lookup' },
        ]),
    } as unknown as Agent;
    const extract = jest.fn(({ output: parsed }) =>
      (parsed as typeof results).map(r => ({ kind: 'web', ...r })),
    );
    const plan: RunPlan = {
      interactive: false,
      prompt: 'find',
      approved: new Map(),
    };
    const logger = mockServices.logger.mock();
    const out = await drain(
      decorateRunStream({
        source: new ReadableStream<ChatEvent>({
          start(controller) {
            for (const id of ['c1', 'c2']) {
              controller.enqueue({
                type: 'ToolEvent',
                id,
                name: 'lookup',
                input: '{}',
              });
              controller.enqueue({
                type: 'ToolResultEvent',
                id,
                output,
                isError: false,
              });
            }
            controller.close();
          },
        }),
        agent,
        credentials: mockCredentials.user(),
        plan,
        extractors: [{ tools: ['search:*'], extract }],
        logger,
        maxToolOutputBytes: 40,
        audit: new ApprovalAudit(logger),
        auditContext: { user: 'u', agent: 'a', sessionId: 's1' },
      }),
    );

    expect(extract).toHaveBeenCalledWith(
      expect.objectContaining({ actionId: 'search:lookup', output: results }),
    );
    const cut = out.filter(e => e.type === 'ToolResultEvent');
    expect(cut).toHaveLength(2);
    cut.forEach(e => expect((e as { output: string }).output).not.toBe(output));
    expect(
      out
        .filter(e => e.type === 'SourceEvent')
        .map(e => (e as { url?: string }).url),
    ).toEqual(['https://example.com/first', 'https://example.com/second']);
    expect(agent.listTools).toHaveBeenCalledTimes(1);
  });
});
