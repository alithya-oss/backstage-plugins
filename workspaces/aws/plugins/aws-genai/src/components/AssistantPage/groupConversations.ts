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
/** A titled run of conversations in the history list. */
export interface ConversationGroup {
  id: 'pinned' | 'today' | 'yesterday' | 'week' | 'earlier';
  label: string;
  conversations: ConversationSummary[];
}
const DAY = 24 * 60 * 60 * 1000;
const LABELS: Record<ConversationGroup['id'], string> = {
  pinned: 'Pinned',
  today: 'Today',
  yesterday: 'Yesterday',
  week: 'Previous 7 days',
  earlier: 'Earlier',
};
const ORDER: ConversationGroup['id'][] = [
  'pinned',
  'today',
  'yesterday',
  'week',
  'earlier',
];
/**
 * Groups conversations by recency in the viewer's calendar: pinned ones
 * first, then today, yesterday, the previous 7 days and earlier. The order
 * inside a group is kept, and empty groups are left out.
 */
export function groupConversations(
  conversations: readonly ConversationSummary[],
  now: Date = new Date(),
): ConversationGroup[] {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const buckets = new Map<ConversationGroup['id'], ConversationSummary[]>();
  for (const conversation of conversations) {
    const time = Date.parse(conversation.lastActivity);
    let id: ConversationGroup['id'];
    if (conversation.pinned) id = 'pinned';
    else if (Number.isNaN(time) || time < startOfToday - 7 * DAY)
      id = 'earlier';
    else if (time >= startOfToday) id = 'today';
    else if (time >= startOfToday - DAY) id = 'yesterday';
    else id = 'week';
    buckets.set(id, [...(buckets.get(id) ?? []), conversation]);
  }
  return ORDER.filter(id => buckets.has(id)).map(id => ({
    id,
    label: LABELS[id],
    conversations: buckets.get(id)!,
  }));
}
