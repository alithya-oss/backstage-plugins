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
import { renderPage, submit } from './__testUtils__/renderPage';
import { tools } from './__testUtils__/renderPage';

describe('Composer', () => {
  it('shows the disclaimer and the chip with the enabled count, and sends only the tools left on', async () => {
    const user = userEvent.setup();
    const { chatStream } = renderPage();
    expect(
      await screen.findByText(/The assistant can make mistakes/),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Tools: 4 of 4 tools' }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Tools and search indexes' }),
    );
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
    await user.keyboard('{Escape}');
    expect(
      await screen.findByRole('button', { name: 'Tools: 3 of 4 tools' }),
    ).toBeInTheDocument();
    await submit('one');
    expect(chatStream.mock.calls[0][0].enabledActions).toEqual([
      'catalog:read',
      'techdocs:read',
      'query-agent-helper',
    ]);
    await user.click(
      screen.getByRole('button', { name: 'Tools: 3 of 4 tools' }),
    );
    await user.click(await screen.findByRole('button', { name: /catalog/ }));
    await user.click(
      await screen.findByRole('switch', { name: 'Read catalog' }),
    );
    await user.keyboard('{Escape}');
    await user.type(screen.getByLabelText('Type a message'), 'two{Enter}');
    expect(await screen.findAllByText('reply')).toHaveLength(2);
    expect(chatStream.mock.calls[1][0].enabledActions).toEqual([
      'techdocs:read',
      'query-agent-helper',
    ]);
  });
  it('sends only the enabled indexes and says the agent cannot search when none is enabled', async () => {
    const user = userEvent.setup();
    const { chatStream } = renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Tools and search indexes' }),
    );
    await user.click(await screen.findByRole('switch', { name: 'Catalog' }));
    expect(screen.queryByText(/cannot search/)).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await submit('one');
    expect(chatStream.mock.calls[0][0].enabledSearchIndexes).toEqual([
      'techdocs',
    ]);
    await user.click(
      screen.getByRole('button', { name: 'Tools and search indexes' }),
    );
    await user.click(await screen.findByRole('switch', { name: 'TechDocs' }));
    expect(screen.getByText(/the agent cannot search/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.type(screen.getByLabelText('Type a message'), 'two{Enter}');
    expect(await screen.findAllByText('reply')).toHaveLength(2);
    expect(chatStream.mock.calls[1][0].enabledSearchIndexes).toEqual([]);
  });
  it('names the model on its button and probes the connection only on request', async () => {
    const user = userEvent.setup();
    const { api } = renderPage();
    const button = await screen.findByRole('button', {
      name: 'Model: llama3',
    });
    expect(button).toHaveTextContent('llama3');
    expect(api.checkModel).not.toHaveBeenCalled();
    await user.click(button);
    expect(await screen.findByText('ollama')).toBeInTheDocument();
    expect(screen.getByText('http://localhost:11434')).toBeInTheDocument();
    expect(screen.getByText('Configured')).toBeInTheDocument();
    expect(api.checkModel).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Check connection' }));
    expect(await screen.findByText('Connected')).toBeInTheDocument();
    expect(api.checkModel).toHaveBeenCalledWith('general');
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
    });
    await user.click(
      await screen.findByRole('button', { name: 'Tools and search indexes' }),
    );
    expect(
      await screen.findByText('The tool list is unavailable.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The index list is unavailable.'),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await submit('hello');
    expect(chatStream.mock.calls[0][0].enabledActions).toBeUndefined();
    await user.click(
      screen.getByRole('button', { name: 'Tools and search indexes' }),
    );
    await user.click(screen.getByRole('button', { name: 'Retry tool list' }));
    expect(
      await screen.findByRole('button', { name: /catalog/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('The tool list is unavailable.'),
    ).not.toBeInTheDocument();
  });
});
