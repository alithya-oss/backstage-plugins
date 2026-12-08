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
  ApiBlueprint,
  createExtensionBlueprint,
  createExtensionDataRef,
  createExtensionInput,
} from '@backstage/frontend-plugin-api';
import { assistantToolUiApiRef } from '../api';
import type {
  ToolUiComponent,
  ToolUiRegistration,
} from '../components/ToolUi/types';

/**
 * Carries a tool UI registration from the extension that contributes it to
 * the assistant page and the chat modal that render it.
 *
 * @public
 */
export const toolUiDataRef = createExtensionDataRef<ToolUiRegistration>().with({
  id: 'aws-genai.assistant-tool-ui',
});

/**
 * Contributes a component that renders the calls of some assistant tools, in
 * place of the generic tool card, on the assistant page and in the chat modal.
 *
 * @public
 */
export const AssistantToolUiBlueprint = createExtensionBlueprint({
  kind: 'assistant-tool-ui',
  attachTo: { id: 'api:aws-genai/assistant-tool-uis', input: 'toolUis' },
  output: [toolUiDataRef],
  dataRefs: { toolUi: toolUiDataRef },
  factory(params: {
    /** Globs of the action IDs whose calls the component renders. */
    tools: string[];
    /** Loads the component when a call of one of the tools is first shown. */
    component: () => Promise<ToolUiComponent>;
  }) {
    return [toolUiDataRef(params)];
  },
});

/** Collects the tool UIs the app registered and hands them to the thread. */
export const assistantToolUiApi = ApiBlueprint.makeWithOverrides({
  name: 'assistant-tool-uis',
  inputs: {
    toolUis: createExtensionInput([toolUiDataRef]),
  },
  factory(originalFactory, { inputs }) {
    const registrations = inputs.toolUis.map(input => input.get(toolUiDataRef));
    return originalFactory(defineParams =>
      defineParams({
        api: assistantToolUiApiRef,
        deps: {},
        factory: () => ({ getRegistrations: () => registrations }),
      }),
    );
  },
});
