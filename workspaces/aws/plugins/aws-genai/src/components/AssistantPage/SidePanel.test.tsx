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

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TestApiProvider } from '@backstage/test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef } from '../../api';
import { AssistantPageContent } from './AssistantPage';

const tools = [
  {
    name: 'catalog:search',
    title: 'Search catalog',
    description: 'Finds entities',
  },
  { name: 'catalog:read', title: 'Read catalog' },
  { name: 'techdocs:read', title: 'Read TechDocs' },
  { name: 'query-agent-helper', title: 'helper', kind: 'agent' },
];
const model = {
  provider: 'ollama',
  modelId: 'llama3',
  baseUrl: 'http://localhost:11434',
  status: 'configured',
};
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
    getModelStatus: jest.fn().mockResolvedValue(model),
    checkModel: jest.fn().mockResolvedValue({ ...model, status: 'connected' }),
    renameConversation: jest.fn().mockResolvedValue(undefined),
    setConversationPinned: jest.fn().mockResolvedValue(undefined),
    deleteConversation: jest.fn().mockResolvedValue(undefined),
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
  it('groups and counts tools, and sends only the enabled ones to the next run', async () => {
    const user = userEvent.setup();
    const { chatStream } = renderPage();
    const catalog = await screen.findByRole('button', { name: /catalog/ });
    expect(catalog).toHaveTextContent('2 tools · 2 of 2 enabled');
    expect(screen.getByRole('button', { name: /Agents/ })).toHaveTextContent(
      '1 tool · 1 of 1 enabled',
    );
    await user.click(catalog);
    const search = await screen.findByRole('switch', {
      name: 'Search catalog',
    });
    expect(search).toBeChecked();
    expect(screen.getByText('Finds entities')).toBeInTheDocument();
    await user.click(search);
    expect(screen.getByRole('button', { name: /catalog/ })).toHaveTextContent(
      '1 of 2 enabled',
    );
    await submit('one');
    expect(chatStream.mock.calls[0][0].enabledActions).toEqual([
      'catalog:read',
      'techdocs:read',
      'query-agent-helper',
    ]);
    await user.click(screen.getByRole('switch', { name: 'Read catalog' }));
    await user.type(screen.getByLabelText('Type a message'), 'two{Enter}');
    expect(await screen.findAllByText('reply')).toHaveLength(2);
    expect(chatStream.mock.calls[1][0].enabledActions).toEqual([
      'techdocs:read',
      'query-agent-helper',
    ]);
  });
  it('shows the configured model and probes the connection only on request', async () => {
    const user = userEvent.setup();
    const { api } = renderPage();
    expect(await screen.findByText('llama3')).toBeInTheDocument();
    expect(screen.getByText('ollama')).toBeInTheDocument();
    expect(screen.getByText('http://localhost:11434')).toBeInTheDocument();
    expect(screen.getByText('Configured')).toBeInTheDocument();
    expect(api.checkModel).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Check connection' }));
    expect(await screen.findByText('Connected')).toBeInTheDocument();
    expect(api.checkModel).toHaveBeenCalledWith('general');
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
    await user.click(screen.getByRole('tab', { name: 'History' }));
    expect(
      await screen.findByText('The conversation list is unavailable.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Status' }));

    await submit('hello');
    expect(chatStream.mock.calls[0][0].enabledActions).toBeUndefined();

    await user.click(screen.getByRole('button', { name: 'Retry tool list' }));
    expect(
      await screen.findByRole('button', { name: /catalog/ }),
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
    await user.click(await screen.findByRole('tab', { name: 'History' }));
    const titles = (await within(panel).findAllByRole('listitem')).map(item =>
      within(item).getAllByRole('button')[0].textContent?.trim(),
    );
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

    await user.click(within(panel).getByRole('button', { name: 'New chat' }));
    expect(screen.queryByText('stored answer')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Type a message'), 'fresh{Enter}');
    await screen.findByText('reply');
    expect(chatStream.mock.calls[1][0].sessionId).toBeUndefined();
  });

  it('groups history by recency, pinned first, and renames, pins and deletes with a refresh each time', async () => {
    const user = userEvent.setup();
    const now = Date.now();
    const getConversations = jest.fn().mockResolvedValue([
      {
        sessionId: 'p',
        title: 'Pinned chat',
        lastActivity: new Date(now - 40 * 86400000).toISOString(),
        pinned: true,
      },
      {
        sessionId: 't',
        title: 'Today chat',
        lastActivity: new Date(now).toISOString(),
      },
    ]);
    const { api } = renderPage({
      getConversations,
      getConversationTurns: jest.fn().mockResolvedValue([]),
    });
    await user.click(await screen.findByRole('tab', { name: 'History' }));
    const pinned = await screen.findByRole('region', { name: 'Pinned' });
    expect(within(pinned).getByText('Pinned chat')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Today' })).getByText(
        'Today chat',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Today chat' }));
    await user.click(
      screen.getByRole('button', { name: 'Actions for Today chat' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Pin' }));
    expect(api.setConversationPinned).toHaveBeenCalledWith(
      'general',
      't',
      true,
    );
    await waitFor(() => expect(getConversations).toHaveBeenCalledTimes(2));
    await user.click(
      screen.getByRole('button', { name: 'Actions for Pinned chat' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const input = screen.getByLabelText('Conversation title');
    await user.clear(input);
    await user.type(input, 'Renamed{Enter}');
    expect(api.renameConversation).toHaveBeenCalledWith(
      'general',
      'p',
      'Renamed',
    );
    await user.click(
      screen.getByRole('button', { name: 'Actions for Today chat' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    expect(api.deleteConversation).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }));
    expect(api.deleteConversation).toHaveBeenCalledWith('general', 't');
    await waitFor(() => expect(getConversations).toHaveBeenCalledTimes(4));
  });
  it('reports an empty conversation list without an error', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: 'History' }));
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
