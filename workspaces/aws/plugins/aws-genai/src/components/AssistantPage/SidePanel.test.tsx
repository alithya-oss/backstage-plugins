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

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TestApiProvider } from '@backstage/test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef } from '../../api';
import { AssistantPageContent } from './AssistantPage';

const tools = [
  {
    name: 'search-catalog',
    title: 'Search catalog',
    description: 'Finds entities',
  },
  { name: 'read-techdocs', title: 'Read TechDocs' },
];
const indexes = [
  { type: 'software-catalog', title: 'Catalog', covered: true },
  { type: 'techdocs', title: 'TechDocs', covered: true },
];

function renderPage(overrides: Record<string, unknown> = {}) {
  const chatStream = jest.fn().mockImplementation(async function* () {
    yield { type: 'ResponseEvent', sessionId: 'new' } as ChatEvent;
    yield { type: 'ChunkEvent', token: 'reply' } as ChatEvent;
  });
  const api = {
    chatStream,
    getAgentTools: jest.fn().mockResolvedValue(tools),
    getSearchIndexes: jest.fn().mockResolvedValue(indexes),
    getConversations: jest.fn().mockResolvedValue([]),
    getConversationTurns: jest.fn(),
    ...overrides,
  };
  render(
    <TestApiProvider apis={[[agentApiRef, api as any]]}>
      <MemoryRouter initialEntries={['/assistant/general']}>
        <Routes>
          <Route
            path="/assistant/:agentName"
            element={<AssistantPageContent />}
          />
        </Routes>
      </MemoryRouter>
    </TestApiProvider>,
  );
  return { api, chatStream };
}

async function submit(text: string) {
  const user = userEvent.setup();
  await user.type(
    await screen.findByLabelText('Type a message'),
    `${text}{Enter}`,
  );
  await screen.findByText('reply');
}

describe('SidePanel', () => {
  it('sends only the enabled tools to the next run, and an empty list when every tool is disabled', async () => {
    const user = userEvent.setup();
    const { chatStream } = renderPage();

    const search = await screen.findByRole('switch', {
      name: 'Search catalog',
    });
    expect(search).toBeChecked();
    expect(screen.getByText('Finds entities')).toBeInTheDocument();
    await user.click(search);
    await submit('one');
    expect(chatStream.mock.calls[0][0].enabledActions).toEqual([
      'read-techdocs',
    ]);

    await user.click(screen.getByRole('switch', { name: 'Read TechDocs' }));
    await user.type(screen.getByLabelText('Type a message'), 'two{Enter}');
    expect(await screen.findAllByText('reply')).toHaveLength(2);
    expect(chatStream.mock.calls[1][0].enabledActions).toEqual([]);
  });

  it('sends only the enabled indexes and says the agent cannot search when none is enabled', async () => {
    const user = userEvent.setup();
    const { chatStream } = renderPage();

    await user.click(await screen.findByRole('switch', { name: 'Catalog' }));
    expect(screen.queryByText(/cannot search/)).not.toBeInTheDocument();
    await submit('one');
    expect(chatStream.mock.calls[0][0].enabledSearchIndexes).toEqual([
      'techdocs',
    ]);

    await user.click(screen.getByRole('switch', { name: 'TechDocs' }));
    expect(await screen.findByRole('status', { name: '' })).toBeDefined();
    expect(screen.getByText(/the agent cannot search/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Type a message'), 'two{Enter}');
    expect(await screen.findAllByText('reply')).toHaveLength(2);
    expect(chatStream.mock.calls[1][0].enabledSearchIndexes).toEqual([]);
  });

  it('reports each list that cannot be loaded with a retry, while the composer still works', async () => {
    const user = userEvent.setup();
    const getAgentTools = jest
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(tools);
    const { chatStream } = renderPage({
      getAgentTools,
      getSearchIndexes: jest.fn().mockRejectedValue(new Error('boom')),
      getConversations: jest.fn().mockRejectedValue(new Error('boom')),
    });

    expect(
      await screen.findByText('The tool list is unavailable.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The index list is unavailable.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The conversation list is unavailable.'),
    ).toBeInTheDocument();

    await submit('hello');
    expect(chatStream.mock.calls[0][0].enabledActions).toBeUndefined();

    await user.click(screen.getByRole('button', { name: 'Retry tool list' }));
    expect(
      await screen.findByRole('switch', { name: 'Search catalog' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('The tool list is unavailable.'),
    ).not.toBeInTheDocument();
  });

  it('lists conversations newest first, opens one and continues it, then starts a fresh one', async () => {
    const user = userEvent.setup();
    let release: (turns: unknown) => void = () => {};
    const getConversationTurns = jest.fn().mockReturnValue(
      new Promise(resolve => {
        release = resolve;
      }),
    );
    const { chatStream } = renderPage({
      getConversations: jest.fn().mockResolvedValue([
        {
          sessionId: 'old',
          title: 'Older chat',
          lastActivity: '2026-01-01T00:00:00Z',
        },
        {
          sessionId: 'recent',
          title: 'Recent chat',
          lastActivity: '2026-02-01T00:00:00Z',
        },
      ]),
      getConversationTurns,
    });

    const panel = await screen.findByRole('complementary');
    const titles = (
      await within(panel).findAllByRole('button', { name: /chat/ })
    ).map(b => b.textContent);
    expect(titles).toEqual(['Recent chat', 'Older chat']);

    await user.click(
      within(panel).getByRole('button', { name: 'Recent chat' }),
    );
    expect(
      await screen.findByText('Opening conversation…'),
    ).toBeInTheDocument();
    await user.type(
      screen.getByLabelText('Type a message'),
      'too early{Enter}',
    );
    expect(chatStream).not.toHaveBeenCalled();

    release([
      { role: 'user', content: 'stored question' },
      { role: 'assistant', content: 'stored answer' },
    ]);
    expect(await screen.findByText('stored answer')).toBeInTheDocument();
    expect(getConversationTurns).toHaveBeenCalledWith('general', 'recent');

    await user.type(
      screen.getByLabelText('Type a message'),
      'follow up{Enter}',
    );
    await screen.findByText('reply');
    expect(chatStream.mock.calls[0][0].sessionId).toBe('recent');

    await user.click(
      within(panel).getByRole('button', { name: 'New conversation' }),
    );
    expect(screen.queryByText('stored answer')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Type a message'), 'fresh{Enter}');
    await screen.findByText('reply');
    expect(chatStream.mock.calls[1][0].sessionId).toBeUndefined();
  });

  it('reports an empty conversation list without an error', async () => {
    renderPage();
    expect(
      await screen.findByText('No conversations yet.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/unavailable/)).not.toBeInTheDocument();
  });

  it('collapses the panel behind a toggle under the narrow breakpoint', async () => {
    const user = userEvent.setup();
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as any;
    try {
      renderPage();
      const toggle = await screen.findByRole('button', {
        name: 'Show settings',
      });
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
      await user.click(toggle);
      expect(await screen.findByRole('complementary')).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it('shows the panel beside the thread at a wide width', async () => {
    renderPage();
    expect(await screen.findByRole('complementary')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Show settings' }),
    ).not.toBeInTheDocument();
  });
});
