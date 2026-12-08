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
import { createApiRef } from '@backstage/core-plugin-api';
import type { ToolUiRegistration } from '../components/ToolUi/types';

/** The tool UIs apps registered with the assistant tool UI extension. */
export interface AssistantToolUiApi {
  getRegistrations(): readonly ToolUiRegistration[];
}

export const assistantToolUiApiRef = createApiRef<AssistantToolUiApi>({
  id: 'plugin.aws-genai.assistant-tool-uis',
});
