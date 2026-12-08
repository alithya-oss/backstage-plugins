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
import userEvent from '@testing-library/user-event';
import { TestApiProvider } from '@backstage/test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef } from '../../../api';
import { AssistantPageContent } from '../AssistantPage';

export const tools = [
  {
    name: 'catalog:search',
    title: 'Search catalog',
    description: 'Finds entities',
  },
  { name: 'catalog:read', title: 'Read catalog' },
  { name: 'techdocs:read', title: 'Read TechDocs' },
  { name: 'query-agent-helper', title: 'helper', kind: 'agent' },
];
export const model = {
  provider: 'ollama',
  modelId: 'llama3',
  baseUrl: 'http://localhost:11434',
  status: 'configured',
};
export const indexes = [
  { type: 'software-catalog', title: 'Catalog', covered: true },
  { type: 'techdocs', title: 'TechDocs', covered: true },
];
/** Renders the page on `/assistant/general` over a mocked agent API. */
export function renderPage(
  overrides: Record<string, unknown> = {},
  extraApis: Array<[any, any]> = [],
  initialUrl = '/assistant/general',
) {
  const chatStream = jest.fn().mockImplementation(async function* chat() {
    yield { type: 'ResponseEvent', sessionId: 'new' } as ChatEvent;
    yield { type: 'ChunkEvent', token: 'reply' } as ChatEvent;
  });
  const api = {
    chatStream,
    getAgentTools: jest.fn().mockResolvedValue(tools),
    getAgentSuggestions: jest.fn().mockResolvedValue([]),
    getSearchIndexes: jest.fn().mockResolvedValue(indexes),
    getConversations: jest.fn().mockResolvedValue([]),
    getConversationTurns: jest.fn(),
    getModelStatus: jest.fn().mockResolvedValue(model),
    checkModel: jest.fn().mockResolvedValue({ ...model, status: 'connected' }),
    renameConversation: jest.fn().mockResolvedValue(undefined),
    setConversationPinned: jest.fn().mockResolvedValue(undefined),
    deleteConversation: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  render(
    <TestApiProvider apis={[[agentApiRef, api as any], ...extraApis]}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route
            path="/assistant/:agentName"
            element={<AssistantPageContent />}
          />
        </Routes>
      </MemoryRouter>
    </TestApiProvider>,
  );
  return { api, chatStream };
}
/** Types `text` and presses Enter, then waits for the reply. */
export async function submit(text: string) {
  const user = userEvent.setup();
  await user.type(
    await screen.findByLabelText('Type a message'),
    `${text}{Enter}`,
  );
  await screen.findByText('reply');
}
/** Pretends the viewport is narrow while `fn` runs. */
export async function withNarrowViewport(fn: () => Promise<void>) {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as any;
  try {
    await fn();
  } finally {
    window.matchMedia = original;
  }
}
