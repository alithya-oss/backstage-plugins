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
import { screen, waitFor } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { configApiRef } from '@backstage/core-plugin-api';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import type { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef, chatModalApiRef, DefaultChatModalApi } from '../../api';
import { assistantRouteRef } from '../../routes';
import { ChatModalHost } from './ChatModalHost';

const Where = () => {
  const { pathname, search } = useLocation();
  return <div>{`at ${pathname}${search}`}</div>;
};
function setup(
  url: string,
  chatModal: Record<string, unknown> = {},
  api = new DefaultChatModalApi(),
) {
  const chatStream = jest.fn().mockImplementation(async function* chat() {
    yield { type: 'ResponseEvent', sessionId: 'new' } as ChatEvent;
    yield { type: 'ChunkEvent', token: 'reply' } as ChatEvent;
  });
  const agentApi = {
    chatStream,
    getAgentTools: jest.fn().mockResolvedValue([]),
    getSearchIndexes: jest.fn().mockResolvedValue([]),
    getModelStatus: jest
      .fn()
      .mockResolvedValue({ provider: 'ollama', status: 'configured' }),
  };
  const result = renderInTestApp(
    <TestApiProvider
      apis={[
        [agentApiRef, agentApi as any],
        [chatModalApiRef, api],
        [
          configApiRef,
          mockApis.config({ data: { genai: { chatModal } } as any }),
        ],
      ]}
    >
      <ChatModalHost />
      <Where />
    </TestApiProvider>,
    {
      routeEntries: [url],
      mountedRoutes: { '/aws-genai-assistant/:agentName': assistantRouteRef },
    },
  );
  return { chatStream, api, result };
}
const trigger = () =>
  screen.findByRole('button', { name: 'Ask the assistant' });
describe('ChatModalHost', () => {
  it('shows the trigger on search, catalog and entity pages only, and mounts nothing when disabled', async () => {
    for (const url of [
      '/search?query=ecs',
      '/catalog?filters[kind]=component',
      '/catalog/default/component/payments',
      '/catalog/default/component/payments/docs',
    ]) {
      const { result } = setup(url);
      await result;
      // Icon only: the accessible name is the label, not visible text.
      expect(await trigger()).not.toHaveTextContent(/\S/);
      document.body.innerHTML = '';
    }
    for (const url of ['/other', '/aws-genai-assistant/general']) {
      await setup(url).result;
      expect(
        screen.queryByRole('button', { name: 'Ask the assistant' }),
      ).not.toBeInTheDocument();
      document.body.innerHTML = '';
    }
    await setup('/search', { enabled: false }).result;
    expect(
      screen.queryByRole('button', { name: 'Ask the assistant' }),
    ).not.toBeInTheDocument();
  });
  it('opens on the entity page with its context chip, sends the context and the configured agent, and answers', async () => {
    const user = userEvent.setup();
    const { chatStream } = setup('/catalog/default/component/payments', {
      agent: 'general',
      surfaces: { entity: { agent: 'entity-agent' } },
    });
    await user.click(await trigger());
    expect(
      await screen.findByText('component:default/payments'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Conversations')).not.toBeInTheDocument();
    await user.type(
      await screen.findByLabelText('Type a message'),
      'who owns this?{Enter}',
    );
    expect(await screen.findByText('reply')).toBeInTheDocument();
    expect(chatStream).toHaveBeenCalledWith(
      expect.objectContaining({
        agentName: 'entity-agent',
        context: { kind: 'entity', entityRef: 'component:default/payments' },
      }),
      expect.any(AbortSignal),
    );
  });
  it('sends no context once the chip is removed, and sends the search term from the search page', async () => {
    const user = userEvent.setup();
    const { chatStream } = setup('/search?query=ecs');
    await user.click(await trigger());
    expect(await screen.findByText('Search: ecs')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove context' }));
    expect(screen.queryByText('Search: ecs')).not.toBeInTheDocument();
    await user.type(
      await screen.findByLabelText('Type a message'),
      'hello{Enter}',
    );
    await screen.findByText('reply');
    expect(chatStream.mock.calls[0][0]).not.toHaveProperty('context');
    expect(chatStream.mock.calls[0][0]).toHaveProperty('agentName', 'general');
  });
  it('closes with Escape and the Close button, and hands the conversation to the Assistant page', async () => {
    const user = userEvent.setup();
    setup('/catalog?filters[kind]=component');
    await user.click(await trigger());
    expect(
      await screen.findByText('Catalog: kind=component'),
    ).toBeInTheDocument();
    const open = screen.getByRole('button', { name: 'Open in Assistant' });
    expect(open).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(async () => expect(await trigger()).toHaveFocus());
    await user.click(await trigger());
    await user.click(await screen.findByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(await trigger());
    await user.type(
      await screen.findByLabelText('Type a message'),
      'hello{Enter}',
    );
    await screen.findByText('reply');
    expect(
      await screen.findByRole('button', { name: 'Open in Assistant' }),
    ).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Open in Assistant' }));
    expect(
      await screen.findByText('at /aws-genai-assistant/general?session=new'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
