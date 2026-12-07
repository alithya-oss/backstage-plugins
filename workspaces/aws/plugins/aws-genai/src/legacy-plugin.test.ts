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

import {
  AgentChatModal,
  AgentChatPage,
  awsGenAiPlugin,
  useAgentChatModal,
} from './legacy-plugin';
import { chatModalApiRef } from './api';
import { rootRouteRef } from './routes';

describe('awsGenAiPlugin (old frontend system)', () => {
  it('should still expose the deprecated plugin and routable page', () => {
    expect(awsGenAiPlugin.getId()).toBe('aws-genai');
    expect(awsGenAiPlugin.routes.root).toBe(rootRouteRef);
    expect(AgentChatPage).toBeDefined();
  });
  it('should expose the chat modal and register its api', () => {
    expect(AgentChatModal).toBeDefined();
    expect(useAgentChatModal).toBeDefined();
    expect(
      Array.from(awsGenAiPlugin.getApis()).map(factory => factory.api.id),
    ).toContain(chatModalApiRef.id);
  });
});
