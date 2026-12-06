/*
 * Copyright 2026 Alithya
 *
 * Licensed under the Mozilla Public License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     https://www.mozilla.org/en-US/MPL/2.0/
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { changelogApiRef } from '../api';
import { ChangelogCard } from './EntityChangelogCard';
import { ChangelogContent } from './EntityChangelogContent';
import { ChangelogProps } from '../util/types';

const entity = (annotations: Record<string, string>) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'sample', annotations },
});

const annotated = entity({
  'changelog-file-ref': 'url:https://example.com/CHANGELOG.md',
});

const parser = (): ChangelogProps[] => [
  {
    versionNumber: '2.0.0',
    versionContent: 'Everything is new',
    actions: [
      {
        name: 'Added',
        counter: 2,
        content: '* alpha feature',
        icon: () => <span>icon-added</span>,
      },
    ],
  },
  {
    versionNumber: '1.0.0',
    versionContent: 'First release',
    actions: [{ name: 'Fixed', counter: 1, content: '* beta fix' }],
  },
];

const render = (ui: JSX.Element, e = annotated) =>
  renderInTestApp(
    <TestApiProvider
      apis={[[changelogApiRef, { readChangelog: async () => 'raw' }]]}
    >
      <EntityProvider entity={e}>{ui}</EntityProvider>
    </TestApiProvider>,
  );

describe('changelog components', () => {
  it('renders the card, counters and a version dialog', async () => {
    await render(<ChangelogCard parser={parser} />);

    expect(await screen.findByText('2.0.0')).toBeInTheDocument();
    expect(screen.getByText('1.0.0')).toBeInTheDocument();
    expect(screen.getByText('2 Added')).toBeInTheDocument();
    expect(screen.getByText('icon-added')).toBeInTheDocument();
    expect(screen.getByText('1 Fixed')).toBeInTheDocument();

    await userEvent.click(screen.getAllByText('See changes')[0]);
    expect(await screen.findByText('Everything is new')).toBeInTheDocument();
  });

  it('renders the full table with one column per action', async () => {
    await render(<ChangelogContent parser={parser} />);

    expect(await screen.findByText('2.0.0')).toBeInTheDocument();
    expect(screen.getByText('Added')).toBeInTheDocument();
    expect(screen.getByText('Fixed')).toBeInTheDocument();
    expect(screen.getByText('alpha feature')).toBeInTheDocument();
    expect(screen.getByText('beta fix')).toBeInTheDocument();
  });

  it('shows the empty state without annotations', async () => {
    await render(<ChangelogCard />, entity({}));

    expect(
      await screen.findByText('Changelog plugin: missing annotations'),
    ).toBeInTheDocument();
    expect(screen.getByText('Read more')).toBeInTheDocument();
  });
});
