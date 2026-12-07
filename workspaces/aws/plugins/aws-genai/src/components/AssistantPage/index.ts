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

export { AssistantPageContent } from './AssistantPage';
export {
  useAssistantThread,
  toAssistantTurns,
  type UseAssistantThreadOptions,
  type UseAssistantThreadResult,
} from './useAssistantThread';
export {
  useAssistantChat,
  type UseAssistantChatOptions,
} from './useAssistantChat';
export { convertMessage } from './convertMessage';
export type * from './assistantThreadTypes';
