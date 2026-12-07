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
import type { ChatContext } from '@alithya-oss/backstage-plugins-aws-genai-common';
/** Prompts offered in an empty chat, by where the modal was opened. */
export function starterPrompts(context: ChatContext | undefined): string[] {
  switch (context?.kind) {
    case 'entity':
      return [
        'Who owns this entity?',
        'Summarize what this entity does.',
        'What does it depend on?',
      ];
    case 'search':
      return [
        'Summarize the most relevant results for this search.',
        'Which documentation should I read first?',
      ];
    case 'catalog':
      return [
        'Which of these entities have no owner?',
        'Give me an overview of these entities.',
      ];
    default:
      return [
        'What can you help me with?',
        'Find the entities and docs about a topic.',
      ];
  }
}
