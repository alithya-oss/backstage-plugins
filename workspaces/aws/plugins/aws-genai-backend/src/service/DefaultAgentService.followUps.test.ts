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
import {
  ChatEvent,
  ChatSession,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { Agent } from '../agent/Agent';
import { SessionStore } from '../database';
import { DefaultAgentService } from './DefaultAgentService';

const owner = 'user:default/guest';
const credentials = mockCredentials.user(owner);
const userInfo = mockServices.userInfo.mock({
  getUserInfo: jest.fn().mockResolvedValue({
    userEntityRef: owner,
    ownershipEntityRefs: [],
  }),
});

const run = (): ChatEvent[] => [
  { type: 'ChunkEvent', token: 'Hello' },
  { type: 'DoneEvent', finishReason: 'stop', messageId: 'm1' },
];

async function drain(stream: ReadableStream<ChatEvent>) {
  const reader = stream.getReader();
  const out: ChatEvent[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out;
    out.push(value);
  }
}

describe('DefaultAgentService follow-up suggestions', () => {
  const logger = mockServices.logger.mock();
  const suggestFollowUps = jest.fn();
  let enabled = true;
  let service: DefaultAgentService;

  beforeEach(() => {
    suggestFollowUps.mockReset().mockResolvedValue(['What else?']);
    enabled = true;
    const agent = {
      stream: jest.fn().mockImplementation(
        async () =>
          new ReadableStream<ChatEvent>({
            start(controller) {
              run().forEach(e => controller.enqueue(e));
              controller.close();
            },
          }),
      ),
      getName: () => 'a',
      getDescription: () => 'A',
      hasFollowUps: () => enabled,
      suggestFollowUps,
      listTools: jest.fn().mockResolvedValue([]),
    } as unknown as Agent;
    const store = {
      getSession: jest.fn().mockResolvedValue({
        sessionId: 's1',
        principal: owner,
      } as ChatSession),
      getLastTurn: jest.fn().mockResolvedValue(undefined),
      appendTurns: jest.fn().mockResolvedValue(undefined),
    } as unknown as SessionStore;
    service = new DefaultAgentService(
      logger,
      userInfo,
      new Map([['a', agent]]),
      store,
      [],
    );
  });

  const chat = (suggestions?: boolean) =>
    service.stream('hi', {
      agentName: 'a',
      sessionId: 's1',
      credentials,
      ...(suggestions !== undefined && { suggestions }),
    });

  it('appends the suggestions after the answer only when the caller asked and the agent allows it', async () => {
    expect(await drain(await chat(true))).toEqual([
      ...run(),
      { type: 'SuggestionsEvent', suggestions: ['What else?'] },
    ]);
    expect(suggestFollowUps).toHaveBeenCalledWith(
      { userMessage: 'hi', reply: 'Hello' },
      expect.objectContaining({ count: 3 }),
    );

    suggestFollowUps.mockClear();
    expect(await drain(await chat())).toEqual(run());
    enabled = false;
    expect(await drain(await chat(true))).toEqual(run());
    expect(suggestFollowUps).not.toHaveBeenCalled();
  });
});
