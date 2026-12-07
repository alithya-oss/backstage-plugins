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
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderPage, submit } from './__testUtils__/renderPage';

beforeEach(() => window.localStorage.clear());
describe('HistorySidebar', () => {
  it('lists conversations newest first on one line each, marks the open one, opens and continues it, then starts a fresh one', async () => {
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
          title: 'Recent chat with a very long title that has to be truncated',
          lastActivity: '2026-02-01T00:00:00Z',
        },
      ]),
      getConversationTurns,
    });
    const nav = await screen.findByRole('navigation', {
      name: 'Conversations',
    });
    expect(await within(nav).findByLabelText('Agent')).toHaveValue('general');
    const rows = await within(nav).findAllByRole('listitem');
    expect(
      rows.map(item => within(item).getAllByRole('button')[0].title),
    ).toEqual([
      'Recent chat with a very long title that has to be truncated',
      'Older chat',
    ]);
    const recent = within(nav).getByRole('button', { name: /^Recent chat/ });
    expect(recent).not.toHaveAttribute('aria-current');
    await user.click(recent);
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
    expect(
      within(nav).getByRole('button', { name: /^Recent chat/ }),
    ).toHaveAttribute('aria-current', 'true');
    await user.type(
      screen.getByLabelText('Type a message'),
      'follow up{Enter}',
    );
    await screen.findByText('reply');
    expect(chatStream.mock.calls[0][0].sessionId).toBe('recent');
    await user.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.queryByText('stored answer')).not.toBeInTheDocument();
    expect(
      within(nav).getByRole('button', { name: /^Recent chat/ }),
    ).not.toHaveAttribute('aria-current');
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
    const pinned = await screen.findByRole('region', { name: 'Pinned' });
    expect(within(pinned).getByText('Pinned chat')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Today' })).getByText(
        'Today chat',
      ),
    ).toBeInTheDocument();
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
  it('searches by title, hides groups without a match and filters pinned conversations', async () => {
    const user = userEvent.setup();
    const now = Date.now();
    renderPage({
      getConversations: jest.fn().mockResolvedValue([
        {
          sessionId: 'p',
          title: 'Deploy notes',
          lastActivity: new Date(now - 40 * 86400000).toISOString(),
          pinned: true,
        },
        {
          sessionId: 't',
          title: 'Catalog questions',
          lastActivity: new Date(now).toISOString(),
        },
      ]),
    });
    expect(await screen.findByText('Catalog questions')).toBeInTheDocument();
    await user.type(
      screen.getByLabelText('Search conversations by title'),
      'CATALOG',
    );
    expect(screen.queryByText('Deploy notes')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Pinned' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Catalog questions')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Search conversations by title'));
    await user.type(
      screen.getByLabelText('Search conversations by title'),
      'nothing like it',
    );
    expect(
      await screen.findByText('No matching conversations.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByText('Catalog questions')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Show/ }));
    await user.click(await screen.findByRole('option', { name: 'Pinned' }));
    expect(screen.getByText('Deploy notes')).toBeInTheDocument();
    expect(screen.queryByText('Catalog questions')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pinned' })).toBeInTheDocument();
  });
  it('has no collapse rail, labels groups in uppercase with their counts and opens the model status', async () => {
    const user = userEvent.setup();
    const now = new Date().toISOString();
    const { api } = renderPage({
      getConversations: jest.fn().mockResolvedValue([
        { sessionId: 'a', title: 'First chat', lastActivity: now },
        { sessionId: 'b', title: 'Second chat', lastActivity: now },
      ]),
    });
    const today = await screen.findByRole('region', { name: 'Today' });
    expect(within(today).getByRole('heading')).toHaveTextContent('Today');
    expect(within(today).getByText('2')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Toggle sidebar' }),
    ).not.toBeInTheDocument();
    const model = await screen.findByRole('button', { name: 'Model: llama3' });
    expect(model).toHaveTextContent('llama3');
    expect(api.checkModel).not.toHaveBeenCalled();
    await user.click(model);
    expect(await screen.findByText('ollama')).toBeInTheDocument();
    expect(screen.getByText('http://localhost:11434')).toBeInTheDocument();
    expect(screen.getByText('Configured')).toBeInTheDocument();
    expect(api.checkModel).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Check connection' }));
    expect(await screen.findByText('Connected')).toBeInTheDocument();
    expect(api.checkModel).toHaveBeenCalledWith('general');
  });
  it('reports an empty list, an unavailable list with a retry and a failed action as an alert', async () => {
    const user = userEvent.setup();
    const getConversations = jest
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue([
        {
          sessionId: 'a',
          title: 'Some chat',
          lastActivity: new Date().toISOString(),
        },
      ]);
    renderPage({
      getConversations,
      renameConversation: jest.fn().mockRejectedValue(new Error('no')),
    });
    expect(
      await screen.findByText('The conversation list is unavailable.'),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Retry conversation list' }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Actions for Some chat' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    await user.type(screen.getByLabelText('Conversation title'), 'x{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The conversation could not be renamed.',
    );
  });
  it('says there are no conversations yet and has no profile footer', async () => {
    renderPage();
    expect(
      await screen.findByText('No conversations yet.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/unavailable/)).not.toBeInTheDocument();
    expect(screen.queryByText('Signed in')).not.toBeInTheDocument();
    await submit('hi');
  });
});
