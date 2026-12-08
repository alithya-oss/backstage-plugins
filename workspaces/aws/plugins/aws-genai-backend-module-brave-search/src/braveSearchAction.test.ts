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
import { createBraveSearchAction } from './braveSearchAction';

describe('createBraveSearchAction', () => {
  afterEach(() => jest.restoreAllMocks());

  it('queries Brave and formats the results', async () => {
    const register = jest.fn();
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        web: {
          results: [
            { title: 'A', url: 'https://a.example', description: 'first' },
          ],
        },
      }),
    } as Response);
    createBraveSearchAction({
      actionsRegistry: { register },
      options: {
        apiKey: 'key',
        baseUrl: 'https://brave.example/res/v1/',
        maxResults: 3,
      },
    });

    const { action, name } = register.mock.calls[0][0];
    const { output } = await action({
      input: { query: 'backstage', count: 10, freshness: 'pw' },
    });

    expect(name).toBe('brave-web-search');
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url.toString()).toBe(
      'https://brave.example/res/v1/web/search?q=backstage&count=3&freshness=pw',
    );
    expect(
      (init!.headers as Record<string, string>)['X-Subscription-Token'],
    ).toBe('key');
    expect(output.response).toBe('1. A\nhttps://a.example\nfirst');

    fetchSpy.mockResolvedValue({ ok: false, status: 429 } as Response);
    await expect(action({ input: { query: 'x' } })).rejects.toThrow(/429/);
  });
});
