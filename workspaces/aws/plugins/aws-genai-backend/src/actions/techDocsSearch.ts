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

import { DiscoveryService, AuthService } from '@backstage/backend-plugin-api';
import { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import { SearchResultSet } from '@backstage/plugin-search-common';

import { buildTypesQuery } from './searchQuery';

const TECHDOCS_INDEX = 'techdocs';

export const createTechDocsSearchAction = ({
  discovery,
  auth,
  actionsRegistry,
}: {
  discovery: DiscoveryService;
  auth: AuthService;
  actionsRegistry: ActionsRegistryService;
}) => {
  actionsRegistry.register({
    name: `search-techdocs`,
    title: `Search TechDocs`,
    attributes: {
      destructive: false,
      readOnly: true,
      idempotent: true,
    },
    description:
      'Searches the Backstage TechDocs internal documentation for the organization.',
    schema: {
      input: z =>
        z.object({
          query: z.string().describe('Search query'),
          types: z
            .array(z.string())
            .describe('Search index types to search')
            .optional()
            .default([TECHDOCS_INDEX]),
          pageLimit: z
            .number()
            .describe('Number of results to return per page')
            .optional()
            .default(5),
          pageCursor: z
            .string()
            .describe('Cursor for the next page')
            .optional(),
        }),
      output: z => z.object({}).passthrough(),
    },
    action: async ({ input, credentials }) => {
      const { pageCursor, query, pageLimit, types } = input;

      let fullQuery = `${buildTypesQuery(
        types,
      )}&term=${query}&pageLimit=${pageLimit}`;

      if (pageCursor) {
        fullQuery += `&pageCursor=${pageCursor}`;
      }

      const url = `${await discovery.getBaseUrl('search')}/query?${fullQuery}`;
      const { token } = await auth.getPluginRequestToken({
        onBehalfOf: credentials,
        targetPluginId: 'search',
      });
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const payload = (await response.json()) as SearchResultSet;

      return {
        output: {
          nextPageCursor: payload.nextPageCursor,
          results: payload.results.map(result => ({
            location: result.document.location,
            title: result.document.title,
            text: result.document.text,
          })),
        },
      };
    },
  });
};
