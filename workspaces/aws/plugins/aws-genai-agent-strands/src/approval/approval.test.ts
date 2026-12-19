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

import { requiresApproval } from './approval';

const action = (id: string, destructive = false) => ({
  id,
  attributes: { destructive, readOnly: false, idempotent: false },
});
const config = (
  overrides: Partial<Parameters<typeof requiresApproval>[1]> = {},
) => ({
  required: [] as string[],
  destructive: 'require' as const,
  timeoutMinutes: 30,
  ...overrides,
});

describe('requiresApproval', () => {
  it('gates matching globs and destructive actions only when asked to', () => {
    const scaffolder = config({ required: ['scaffolder:*'] });
    expect(requiresApproval(action('scaffolder:run'), scaffolder)).toBe(true);
    expect(requiresApproval(action('catalog:get'), scaffolder)).toBe(false);
    // Glob characters other than `*` match literally.
    expect(requiresApproval(action('aXb'), config({ required: ['a.b'] }))).toBe(
      false,
    );

    expect(requiresApproval(action('other:run', true), config())).toBe(true);
    expect(requiresApproval(action('other:read'), config())).toBe(false);
    expect(
      requiresApproval(
        action('other:run', true),
        config({ destructive: 'skip' }),
      ),
    ).toBe(false);
    expect(
      requiresApproval(
        action('scaffolder:run', true),
        config({ destructive: 'skip', required: ['scaffolder:*'] }),
      ),
    ).toBe(true);
  });
});
