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
import { InputError } from '@backstage/errors';
import { validateRunRequest, type RunRequestShape } from './validateRunRequest';

const approve = [{ approvalId: 'a1', decision: 'approve' as const }];
const check = (request: Partial<RunRequestShape>) => () =>
  validateRunRequest({ principalType: 'user', ...request });

describe('validateRunRequest', () => {
  it('accepts plain, branching and resuming requests and tells whether they branch', () => {
    expect(check({})()).toEqual({ branching: false });
    expect(check({ sessionId: 's1' })()).toEqual({ branching: false });
    expect(check({ sessionId: 's1', resume: approve })()).toEqual({
      branching: false,
    });
    expect(check({ sessionId: 's1', parentMessageId: 'm1' })()).toEqual({
      branching: true,
    });
    expect(check({ sessionId: 's1', parentMessageId: null })()).toEqual({
      branching: true,
    });
    expect(
      check({ sessionId: 's1', regenerate: true, parentMessageId: 'u1' })(),
    ).toEqual({ branching: true });
    // Editing from the start without a conversation starts a new one.
    expect(check({ parentMessageId: null })()).toEqual({ branching: true });
  });

  it('refuses requests that cannot apply to their conversation', () => {
    expect(check({ resume: approve })).toThrow(InputError);
    expect(
      check({ sessionId: 's1', resume: approve, parentMessageId: 'm1' }),
    ).toThrow(/cannot start a branch/);
    expect(
      check({ sessionId: 's1', resume: approve, messageIds: { user: 'u1' } }),
    ).toThrow(/cannot start a branch/);
    expect(check({ parentMessageId: 'm1' })).toThrow(/only start on a/);
    expect(check({ regenerate: true })).toThrow(/only start on a/);
    expect(
      check({
        sessionId: 's1',
        parentMessageId: null,
        principalType: 'service',
      }),
    ).toThrow(/signed-in user/);
    expect(check({ sessionId: 's1', principalType: 'service' })()).toEqual({
      branching: false,
    });
  });
});
