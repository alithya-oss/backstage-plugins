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
import { assistantToolUiApiRef } from '../../api';
import { ToolUi, ToolUiContext } from './ToolUi';

describe('TechDocs tool UI', () => {
  it('lists the pages a search found, with links under the app base path', async () => {
    await renderInTestApp(
      <TestApiProvider
        apis={[
          [
            configApiRef,
            mockApis.config({ data: { app: { baseUrl: 'http://x/portal' } } }),
          ],
          [assistantToolUiApiRef, { getRegistrations: () => [] }],
        ]}
      >
        <ToolUiContext.Provider
          value={{
            actionIds: new Map([
              ['search-techdocs', 'aws-genai:search-techdocs'],
            ]),
          }}
        >
          <ToolUi
            {...({
              type: 'tool-call',
              toolCallId: 'c1',
              toolName: 'search-techdocs',
              args: {},
              argsText: '{}',
              status: { type: 'complete' },
              respondToApproval: jest.fn(),
              result: JSON.stringify({
                output: {
                  results: [
                    {
                      location: '/docs/default/component/a/',
                      title: 'Deploy A',
                      text: 'Steps',
                    },
                  ],
                },
              }),
            } as any)}
          />
        </ToolUiContext.Provider>
      </TestApiProvider>,
    );
    expect(
      await screen.findByRole('link', { name: 'Deploy A' }),
    ).toHaveAttribute('href', '/portal/docs/default/component/a/');
    expect(screen.getByText('Steps')).toBeInTheDocument();
  });
});
