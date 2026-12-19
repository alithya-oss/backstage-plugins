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

import { describeProviderError } from './errors';

describe('describeProviderError', () => {
  it('keeps the status and the reason', () => {
    const error = Object.assign(new Error('Too many requests'), {
      name: 'ThrottlingException',
      $metadata: { httpStatusCode: 429 },
    });

    expect(describeProviderError(error)).toBe(
      'Request failed (status 429): ThrottlingException: Too many requests',
    );
  });

  it('drops the API key, bearer tokens and headers the error carries', () => {
    const error = Object.assign(
      new Error(
        'Incorrect API key provided: sk-live-1234567890abcdef. Authorization: Bearer abc.def',
      ),
      {
        status: 401,
        headers: { authorization: 'Bearer abc.def' },
        config: { apiKey: 'sk-live-1234567890abcdef' },
      },
    );

    const message = describeProviderError(error, ['sk-live-1234567890abcdef']);

    expect(message).toContain('status 401');
    expect(message).not.toContain('sk-live');
    expect(message).not.toContain('abc.def');
    expect(message).not.toContain('Bearer');
  });

  it('redacts a secret that matches no known pattern and bounds the length', () => {
    const message = describeProviderError(
      new Error(`key=hunter2 ${'x'.repeat(1000)}`),
      ['hunter2'],
    );

    expect(message).not.toContain('hunter2');
    expect(message.length).toBeLessThan(400);
    expect(describeProviderError('boom')).toBe('Request failed: Unknown error');
  });
});
