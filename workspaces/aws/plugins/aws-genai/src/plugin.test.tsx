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

import { renderTestApp } from '@backstage/frontend-test-utils';
import { screen } from '@testing-library/react';
import { awsGenAiPlugin } from './plugin';
import defaultExport, { awsGenAiPlugin as legacyPlugin } from './index';
import { agentApiRef } from './api';
import { assistantRouteRef, rootRouteRef } from './routes';

jest.mock('./components/AgentPage', () => ({
  AgentPageContent: () => <div>agent chat page content</div>,
}));

jest.mock('./components/AssistantPage', () => ({
  AssistantPageContent: () => <div>assistant page content</div>,
}));

describe('awsGenAiPlugin (new frontend system)', () => {
  it('should be wired as the default export of the package entry point', () => {
    expect(defaultExport).toBe(awsGenAiPlugin);
    // The named export stays the deprecated old frontend system plugin, so
    // existing apps are not broken by the new default export.
    expect(legacyPlugin).not.toBe(awsGenAiPlugin);
    expect(legacyPlugin.getId()).toBe('aws-genai');
  });

  it('should register the agent api and chat page extensions', () => {
    expect(awsGenAiPlugin.pluginId).toBe('aws-genai');
    expect(awsGenAiPlugin.routes.root).toBe(rootRouteRef);
    expect(awsGenAiPlugin.getExtension('api:aws-genai')).toBeDefined();
    expect(awsGenAiPlugin.getExtension('page:aws-genai')).toBeDefined();
    expect(agentApiRef.id).toBe('plugin.aws-genai-agent.service');
  });

  it('should render the chat page on the agent route', async () => {
    renderTestApp({
      features: [awsGenAiPlugin],
      initialRouteEntries: ['/aws-genai/my-agent'],
    });

    expect(
      await screen.findByText('agent chat page content'),
    ).toBeInTheDocument();
  });

  it('should register the assistant page on its own route', () => {
    expect(awsGenAiPlugin.routes.assistant).toBe(assistantRouteRef);
    expect(assistantRouteRef).not.toBe(rootRouteRef);
    expect(
      awsGenAiPlugin.getExtension('page:aws-genai/assistant'),
    ).toBeDefined();
  });

  it('should render the assistant page for an agent, leaving the chat page unchanged', async () => {
    renderTestApp({
      features: [awsGenAiPlugin],
      initialRouteEntries: ['/aws-genai-assistant/my-agent'],
    });

    expect(
      await screen.findByText('assistant page content'),
    ).toBeInTheDocument();
    expect(screen.queryByText('agent chat page content')).toBeNull();
  });

  it('should render only the chat page when the legacy path is opened', async () => {
    renderTestApp({
      features: [awsGenAiPlugin],
      initialRouteEntries: ['/aws-genai/my-agent'],
    });

    expect(
      await screen.findByText('agent chat page content'),
    ).toBeInTheDocument();
    expect(screen.queryByText('assistant page content')).toBeNull();
  });
  it('should register the chat modal api, host and entity menu item', () => {
    expect(
      awsGenAiPlugin.getExtension('api:aws-genai/chat-modal'),
    ).toBeDefined();
    expect(
      awsGenAiPlugin.getExtension('app-root-element:aws-genai/chat-modal'),
    ).toBeDefined();
    expect(
      awsGenAiPlugin.getExtension(
        'entity-context-menu-item:aws-genai/chat-modal',
      ),
    ).toBeDefined();
  });
});
