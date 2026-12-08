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
import { ConflictError } from '@backstage/errors';
import { RunLock } from './RunLock';

describe('RunLock', () => {
  it('holds one run per conversation, frees it on release, and ignores a second release', () => {
    const lock = new RunLock();
    const first = lock.acquire('s1');
    expect(() => lock.acquire('s1')).toThrow(ConflictError);
    const other = lock.acquire('s2');

    first();
    const second = lock.acquire('s1');
    // The first run's release, called again, must not free the second run.
    first();
    expect(() => lock.acquire('s1')).toThrow(ConflictError);

    second();
    other();
    expect(() => lock.acquire('s1')).not.toThrow();
    expect(() => lock.acquire('s2')).not.toThrow();
  });
});
