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
import {
  renderInTestApp,
  mockApis,
  TestApiProvider,
} from '@backstage/test-utils';
import { configApiRef } from '@backstage/core-plugin-api';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { SourcesList } from './SourcesList';

const config = mockApis.config({
  data: { app: { baseUrl: 'http://localhost:3000/portal' } },
});

describe('SourcesList', () => {
  it('numbers each source once, links only safe addresses and resolves entities', async () => {
    await renderInTestApp(
      <TestApiProvider apis={[[configApiRef, config]]}>
        <SourcesList
          sources={[
            {
              id: 'techdocs:/docs/a',
              kind: 'techdocs',
              title: 'Docs A',
              url: '/docs/default/component/a/',
            },
            {
              id: 'web:x',
              kind: 'web',
              title: 'External',
              url: 'https://example.com/x',
            },
            // The same page cited again by another call.
            {
              id: 'techdocs:other-id',
              kind: 'techdocs',
              title: 'Docs A again',
              url: '/docs/default/component/a/',
            },
            {
              id: 'web:bad',
              kind: 'web',
              title: 'Script',
              url: `${'java'}script:alert(1)`,
            },
            {
              id: 'catalog:component:default/b',
              kind: 'catalog',
              title: 'Service B',
              entityRef: 'component:default/b',
            },
          ]}
        />
      </TestApiProvider>,
      {
        mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
      },
    );

    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByText('[1]')).toBeInTheDocument();
    expect(screen.getByText('[4]')).toBeInTheDocument();
    expect(screen.queryByText('Docs A again')).toBeNull();
    expect(screen.getByRole('link', { name: 'Docs A' })).toHaveAttribute(
      'href',
      '/portal/docs/default/component/a/',
    );
    const external = screen.getByRole('link', { name: 'External' });
    expect(external).toHaveAttribute('href', 'https://example.com/x');
    expect(external).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByRole('link', { name: 'Script' })).toBeNull();
    expect(screen.getByText('Script')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Service B' })).toHaveAttribute(
      'href',
      '/catalog/default/component/b',
    );
  });

  it('renders nothing without sources', async () => {
    await renderInTestApp(
      <TestApiProvider apis={[[configApiRef, config]]}>
        <SourcesList sources={[]} />
      </TestApiProvider>,
    );
    expect(screen.queryByText('Sources')).toBeNull();
  });
});
