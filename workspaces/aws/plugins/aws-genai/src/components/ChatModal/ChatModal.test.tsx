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
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import type { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef } from '../../api';
import { assistantRouteRef } from '../../routes';
import { AgentChatModal } from './AgentChatModal';

describe('AgentChatModal', () => {
  it('shows the context and starter prompts without a history column, sends a starter prompt, and closes', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const chatStream = jest.fn().mockImplementation(async function* chat() {
      yield { type: 'ChunkEvent', token: 'reply' } as ChatEvent;
    });
    const agentApi = {
      chatStream,
      getAgentTools: async () => [],
      getSearchIndexes: async () => [],
      getModelStatus: async () => ({
        provider: 'ollama',
        status: 'configured',
      }),
    };
    await renderInTestApp(
      <TestApiProvider apis={[[agentApiRef, agentApi as any]]}>
        <AgentChatModal
          isOpen
          onClose={onClose}
          surface="catalog"
          context={{ kind: 'catalog' }}
        />
      </TestApiProvider>,
      {
        mountedRoutes: { '/aws-genai-assistant/:agentName': assistantRouteRef },
      },
    );
    expect(
      await screen.findByText('Catalog (all entities)'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Conversations')).not.toBeInTheDocument();
    expect(screen.getByText('Agent: general')).toBeInTheDocument();
    expect(await screen.findByText('Configured')).toBeInTheDocument();
    expect(screen.queryByText('Model status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Model' })).toBeInTheDocument();
    await user.click(
      await screen.findByText('Give me an overview of these entities.'),
    );
    expect(await screen.findByText('reply')).toBeInTheDocument();
    expect(chatStream).toHaveBeenCalledWith(
      expect.objectContaining({
        userMessage: 'Give me an overview of these entities.',
        agentName: 'general',
        context: { kind: 'catalog' },
      }),
      expect.any(AbortSignal),
    );
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  }, 30000);

  it('offers the configured suggestions without a context and keeps the contextual starters with one', async () => {
    const agentApi = {
      chatStream: jest.fn(),
      getAgentTools: async () => [],
      getSearchIndexes: async () => [],
      getAgentSuggestions: async () => ['Ask about my service'],
      getModelStatus: async () => ({
        provider: 'ollama',
        status: 'configured',
      }),
    };
    const routes = {
      mountedRoutes: { '/aws-genai-assistant/:agentName': assistantRouteRef },
    };
    const open = (context?: { kind: 'catalog' }) =>
      renderInTestApp(
        <TestApiProvider apis={[[agentApiRef, agentApi as any]]}>
          <AgentChatModal
            isOpen
            onClose={jest.fn()}
            surface="catalog"
            context={context}
          />
        </TestApiProvider>,
        routes,
      );

    const first = await open();
    expect(await screen.findByText('Ask about my service')).toBeInTheDocument();
    expect(screen.queryByText('What can you help me with?')).toBeNull();
    first.unmount();

    await open({ kind: 'catalog' });
    expect(
      await screen.findByText('Give me an overview of these entities.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Ask about my service')).toBeNull();
  }, 30000);
});
