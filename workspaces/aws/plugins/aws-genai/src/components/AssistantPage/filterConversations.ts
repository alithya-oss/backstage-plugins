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
import type { ConversationSummary } from '@alithya-oss/backstage-plugins-aws-genai-common';
/** The title a conversation is listed under. */
export const conversationTitle = (c: ConversationSummary) =>
  c.title ?? 'Untitled conversation';
/**
 * Narrows the list to the conversations whose title contains `query`
 * (case-insensitive, surrounding whitespace ignored) and, optionally, to the
 * pinned ones. The input order is kept.
 */
export function filterConversations(
  conversations: readonly ConversationSummary[],
  query: string,
  pinnedOnly = false,
): ConversationSummary[] {
  const needle = query.trim().toLowerCase();
  return conversations.filter(
    c =>
      (!pinnedOnly || c.pinned) &&
      (!needle || conversationTitle(c).toLowerCase().includes(needle)),
  );
}
