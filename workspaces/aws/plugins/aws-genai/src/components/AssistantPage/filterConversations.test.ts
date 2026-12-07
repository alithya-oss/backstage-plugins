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
import { filterConversations } from './filterConversations';

describe('filterConversations', () => {
  const list = [
    { sessionId: 'a', title: 'Catalog Questions', pinned: true },
    { sessionId: 'b', title: 'Deploy notes' },
    { sessionId: 'c' },
  ] as any[];
  const ids = (items: any[]) => items.map(c => c.sessionId);
  it('matches titles case-insensitively, ignores surrounding spaces and can keep only pinned ones', () => {
    expect(filterConversations(list, '')).toHaveLength(3);
    expect(ids(filterConversations(list, '  CATALOG '))).toEqual(['a']);
    expect(ids(filterConversations(list, 'untitled'))).toEqual(['c']);
    expect(filterConversations(list, 'zzz')).toEqual([]);
    expect(ids(filterConversations(list, '', true))).toEqual(['a']);
    expect(filterConversations(list, 'deploy', true)).toEqual([]);
  });
});
