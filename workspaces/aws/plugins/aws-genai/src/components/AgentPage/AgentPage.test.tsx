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
import { Route, Routes } from 'react-router-dom';
import { configApiRef } from '@backstage/core-plugin-api';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { agentApiRef } from '../../api';
import { assistantRouteRef } from '../../routes';
import { AgentPageContent } from './AgentPage';

const render = (mountAssistant: boolean) =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [agentApiRef, { chatStream: jest.fn() } as any],
        [configApiRef, mockApis.config()],
      ]}
    >
      <Routes>
        <Route path="/aws-genai/:agentName" element={<AgentPageContent />} />
      </Routes>
    </TestApiProvider>,
    {
      routeEntries: ['/aws-genai/payments'],
      ...(mountAssistant && {
        mountedRoutes: {
          '/aws-genai-assistant/:agentName': assistantRouteRef,
        },
      }),
    },
  );

describe('AgentPageContent', () => {
  it('says the page is deprecated and links to the Assistant page of the same agent, when it is mounted', async () => {
    await render(true);
    expect(
      await screen.findByText('This chat page is deprecated'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Open the Assistant page' }),
    ).toHaveAttribute('href', '/aws-genai-assistant/payments');
    // The historical chat stays usable under the notice.
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('keeps the notice without a link when the Assistant page is not mounted', async () => {
    await render(false);
    expect(
      await screen.findByText('This chat page is deprecated'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Open the Assistant page' }),
    ).not.toBeInTheDocument();
  });
});
