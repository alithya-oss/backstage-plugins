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
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { renderPage } from './__testUtils__/renderPage';

describe('AssistantPage suggestions', () => {
  it('offers the configured suggestions on an empty conversation, sends one, then offers the follow-ups of the answer and asks for them', async () => {
    const user = userEvent.setup();
    const chatStream = jest
      .fn()
      .mockImplementationOnce(async function* first() {
        yield { type: 'ResponseEvent', sessionId: 'new' } as ChatEvent;
        yield { type: 'ChunkEvent', token: 'reply' } as ChatEvent;
        yield {
          type: 'DoneEvent',
          finishReason: 'stop',
          messageId: 'm',
        } as ChatEvent;
        yield {
          type: 'SuggestionsEvent',
          suggestions: ['Tell me more', 'Show an example'],
        } as ChatEvent;
      })
      .mockImplementation(async function* next() {
        yield { type: 'ChunkEvent', token: 'second' } as ChatEvent;
        yield {
          type: 'DoneEvent',
          finishReason: 'stop',
          messageId: 'm2',
        } as ChatEvent;
      });
    renderPage({
      chatStream,
      getAgentSuggestions: jest
        .fn()
        .mockResolvedValue(['What can you do?', 'Find docs for my service']),
    });

    await user.click(await screen.findByText('What can you do?'));
    expect(await screen.findByText('Tell me more')).toBeInTheDocument();
    expect(screen.getByText('Show an example')).toBeInTheDocument();
    expect(screen.queryByText('Find docs for my service')).toBeNull();
    expect(chatStream).toHaveBeenCalledWith(
      expect.objectContaining({
        userMessage: 'What can you do?',
        features: expect.arrayContaining(['suggestions']),
      }),
      expect.any(AbortSignal),
    );

    await user.click(screen.getByText('Tell me more'));
    expect(await screen.findByText('second')).toBeInTheDocument();
    expect(chatStream).toHaveBeenLastCalledWith(
      expect.objectContaining({ userMessage: 'Tell me more' }),
      expect.any(AbortSignal),
    );
    expect(screen.queryByText('Show an example')).toBeNull();
  }, 30000);

  it('shows no suggestions when the agent has none or they cannot be read', async () => {
    renderPage({
      getAgentSuggestions: jest.fn().mockRejectedValue(new Error('down')),
    });

    expect(await screen.findByText('How can I help?')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Suggestions' })).toBeNull();
  });
});
