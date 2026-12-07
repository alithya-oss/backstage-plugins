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
import { groupConversations } from './groupConversations';

describe('groupConversations', () => {
  it('groups by recency with pinned first, keeps order and omits empty groups', () => {
    const now = new Date(2026, 5, 15, 12, 0, 0);
    const local = (day: number, hour = 9) =>
      new Date(2026, 5, day, hour).toISOString();
    const items = [
      { sessionId: 'a', lastActivity: local(15, 11) },
      { sessionId: 'b', lastActivity: local(15, 8) },
      { sessionId: 'c', lastActivity: local(14, 23) },
      { sessionId: 'd', lastActivity: local(9, 10) },
      { sessionId: 'e', lastActivity: local(7, 10) },
      { sessionId: 'f', lastActivity: local(1), pinned: true },
      { sessionId: 'g', lastActivity: 'not a date' },
    ];
    const groups = groupConversations(items, now);
    expect(
      groups.map(g => [g.label, g.conversations.map(c => c.sessionId)]),
    ).toEqual([
      ['Pinned', ['f']],
      ['Today', ['a', 'b']],
      ['Yesterday', ['c']],
      ['Previous 7 days', ['d']],
      ['Earlier', ['e', 'g']],
    ]);
    expect(groupConversations([items[0]], now).map(g => g.id)).toEqual([
      'today',
    ]);
    expect(groupConversations([], now)).toEqual([]);
  });
});
