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

const attributes = { readOnly: true, destructive: false, idempotent: true };

const registryTools = [
  {
    name: 'get-catalog-entity',
    id: 'catalog:get-catalog-entity',
    pluginId: 'catalog',
    title: 'Get catalog entity',
    description: 'Reads one entity',
    kind: 'action',
    attributes,
  },
  {
    name: 'unregister-entity',
    id: 'catalog:unregister-entity',
    pluginId: 'catalog',
    title: 'Unregister entity',
    kind: 'action',
    attributes: { readOnly: false, destructive: true, idempotent: false },
  },
  {
    name: 'execute-template',
    id: 'scaffolder:execute-template',
    pluginId: 'scaffolder',
    title: 'Execute template',
    kind: 'action',
    attributes: { ...attributes, readOnly: false },
  },
  { name: 'query-agent-helper', title: 'helper', kind: 'agent' },
];

describe('ToolGroups with registry tools', () => {
  it('groups tools by source plugin with real ids and attributes, keeps destructive ones off until switched on, and sends registry ids', async () => {
    const user = userEvent.setup();
    const { chatStream } = renderPage({
      getAgentTools: jest.fn().mockResolvedValue(registryTools),
    });

    expect(
      await screen.findByRole('button', { name: 'Tools: 3 of 4 tools' }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Tools and search indexes' }),
    );

    const catalog = await screen.findByRole('button', { name: /catalog/ });
    expect(catalog).toHaveTextContent('2 tools · 1 of 2 enabled');
    expect(
      screen.getByRole('button', { name: /scaffolder/ }),
    ).toHaveTextContent('1 tool · 1 of 1 enabled');
    expect(screen.getByRole('button', { name: /Agents/ })).toHaveTextContent(
      '1 tool · 1 of 1 enabled',
    );

    await user.click(catalog);
    expect(await screen.findByText('catalog:get-catalog-entity')).toBeVisible();
    expect(screen.getByText(/read-only, idempotent/)).toBeInTheDocument();
    expect(screen.getByText(/destructive/)).toBeInTheDocument();
    expect(screen.getByText('Reads one entity')).toBeInTheDocument();
    const destructive = screen.getByRole('switch', {
      name: 'Unregister entity',
    });
    expect(destructive).not.toBeChecked();
    expect(
      screen.getByRole('switch', { name: 'Get catalog entity' }),
    ).toBeChecked();

    await user.click(destructive);
    expect(screen.getByRole('button', { name: /catalog/ })).toHaveTextContent(
      '2 of 2 enabled',
    );
    await user.click(
      screen.getByRole('switch', { name: 'Get catalog entity' }),
    );
    await user.keyboard('{Escape}');

    await submit('go');
    expect(chatStream.mock.calls[0][0].enabledActions).toEqual([
      'catalog:unregister-entity',
      'scaffolder:execute-template',
      'query-agent-helper',
    ]);
  });
});
