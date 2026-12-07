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
import { render, screen } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { agentApiRef } from '../../api';
import { AgentPageImpl } from './AgentPage';

describe('AgentPageImpl (old frontend system)', () => {
  it('renders the Assistant page layout for the agent of the route', async () => {
    const api = {
      getAgentTools: async () => [],
      getSearchIndexes: async () => [],
      getConversations: async () => [],
      getModelStatus: async () => ({
        provider: 'ollama',
        status: 'configured',
      }),
    };
    render(
      <TestApiProvider apis={[[agentApiRef, api as any]]}>
        <MemoryRouter initialEntries={['/aws-genai/general']}>
          <Routes>
            <Route
              path="/aws-genai/:agentName"
              element={<AgentPageImpl title="Chat" />}
            />
          </Routes>
        </MemoryRouter>
      </TestApiProvider>,
    );
    expect(await screen.findByLabelText('Type a message')).toBeInTheDocument();
    expect(
      screen.getByRole('navigation', { name: 'Conversations' }),
    ).toBeInTheDocument();
  });
});
