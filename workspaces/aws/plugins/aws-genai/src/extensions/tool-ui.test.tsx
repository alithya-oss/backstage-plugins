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
import { ApiBlueprint } from '@backstage/frontend-plugin-api';
import { createExtensionTester } from '@backstage/frontend-test-utils';
import { awsGenAiPlugin } from '../plugin';
import { assistantToolUiApiRef } from '../api';
import { AssistantToolUiBlueprint, assistantToolUiApi } from './tool-ui';

describe('assistant tool UI extensions', () => {
  it('is part of the plugin, so the page and the chat modal read the same registrations', () => {
    expect(
      awsGenAiPlugin.getExtension('api:aws-genai/assistant-tool-uis'),
    ).toBeDefined();
  });

  it('hands the registrations of the extensions attached to it to the thread', () => {
    const component = async () => () => null;
    // The tester mounts the extension without a plugin.
    const subject = { id: 'api:assistant-tool-uis', input: 'toolUis' };
    const tester = createExtensionTester(assistantToolUiApi)
      .add(
        AssistantToolUiBlueprint.make({
          name: 'first',
          attachTo: subject,
          params: { tools: ['my-plugin:*'], component },
        }),
      )
      .add(
        AssistantToolUiBlueprint.make({
          name: 'second',
          attachTo: subject,
          params: { tools: ['other:lookup'], component },
        }),
      );

    const factory = tester.get(ApiBlueprint.dataRefs.factory);
    expect(factory.api).toBe(assistantToolUiApiRef);
    const api = factory.factory({}) as any;
    expect(
      api.getRegistrations().map((r: { tools: string[] }) => r.tools),
    ).toEqual([['my-plugin:*'], ['other:lookup']]);
  });
});
