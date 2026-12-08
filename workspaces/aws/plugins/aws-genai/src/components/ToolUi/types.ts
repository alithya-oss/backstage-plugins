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
import type { ComponentType } from 'react';
import type { ToolCallMessagePartProps } from '@assistant-ui/react';

/**
 * Renders one tool call. It receives what the generic tool card receives: the
 * tool's name, its arguments as object and text, the result and whether the
 * call failed. Nothing is passed that the card does not already show.
 *
 * @public
 */
export type ToolUiComponent = ComponentType<ToolCallMessagePartProps>;

/**
 * A component that renders the calls of some tools in place of the generic
 * tool card.
 *
 * @public
 */
export interface ToolUiRegistration {
  /**
   * IDs of the actions whose calls the component renders, as globs where `*`
   * matches any characters, such as `catalog:*`. A tool whose action ID is not
   * known is matched by its name.
   */
  tools: string[];
  /** Loads the component when a call of one of the tools is first shown. */
  component: () => Promise<ToolUiComponent>;
}
