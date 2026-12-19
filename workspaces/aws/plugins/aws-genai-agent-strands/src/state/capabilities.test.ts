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

import { assertStateCapabilities, STATE_CAPABILITIES } from './capabilities';

describe('assertStateCapabilities', () => {
  it('accepts the database storage and names the missing capability otherwise', () => {
    expect(() =>
      assertStateCapabilities('a', { type: 'database' }),
    ).not.toThrow();

    expect(() =>
      assertStateCapabilities('My Agent', {
        type: 'session-manager',
        storage: { type: 'file', directory: '/tmp/x' },
      }),
    ).toThrow(/Agent 'My Agent'.*'file'.*lowercase/);

    const original = STATE_CAPABILITIES.file;
    (STATE_CAPABILITIES as any).file = ['list', 'load'];
    try {
      expect(() =>
        assertStateCapabilities('a', {
          type: 'session-manager',
          storage: { type: 'file', directory: '/tmp/x' },
        }),
      ).toThrow(/Agent 'a'.*'file'.*'interrupts'/);
    } finally {
      (STATE_CAPABILITIES as any).file = original;
    }
  });
});
