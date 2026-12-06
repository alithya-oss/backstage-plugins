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

import { JsonObject } from '@backstage/types';
import { mockServices } from '@backstage/backend-test-utils';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';
import { mockCredentials } from '@backstage/backend-test-utils';
import { createCatalogSearchAction } from './catalogSearch';
import { createTechDocsSearchAction } from './techDocsSearch';

describe('search actions', () => {
  const fetchMock = jest.fn();
  const originalFetch = global.fetch;

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      text: async () => '{}',
      json: async () => ({ results: [] }),
    });
    global.fetch = fetchMock;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  const setup = (create: typeof createCatalogSearchAction, name: string) => {
    const actionsRegistry = actionsRegistryServiceMock();
    const discovery = mockServices.discovery();
    const auth = mockServices.auth();

    create({ discovery, auth, actionsRegistry });

    return (input: JsonObject) =>
      actionsRegistry.invoke({
        id: `test:${name}`,
        input,
        credentials: mockCredentials.user(),
      });
  };

  const queryOf = () => decodeURIComponent(fetchMock.mock.calls[0][0]);

  it.each([
    [createCatalogSearchAction, 'search-catalog', 'software-catalog'],
    [createTechDocsSearchAction, 'search-techdocs', 'techdocs'],
  ])(
    '%p searches its historical index by default',
    async (create, name, index) => {
      await setup(create, name)({ query: 'foo' });

      expect(queryOf()).toContain(`?types[0]=${index}&term=foo&pageLimit=`);
      expect(queryOf()).not.toContain('types[1]');
    },
  );

  it.each([
    [createCatalogSearchAction, 'search-catalog'],
    [createTechDocsSearchAction, 'search-techdocs'],
  ])('%p searches the index types it is given', async (create, name) => {
    await setup(create, name)({ query: 'foo', types: ['adr', 'techdocs'] });

    expect(queryOf()).toContain('types[0]=adr&types[1]=techdocs&term=foo');
  });
});
