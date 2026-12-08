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
import { InvokeWebSearchCommand } from '@aws-sdk/client-bedrock-agentcore';
import { createAgentcoreWebSearchAction } from './agentcoreWebSearchAction';

describe('createAgentcoreWebSearchAction', () => {
  it('calls InvokeWebSearch with the configured filters and formats results', async () => {
    const register = jest.fn();
    const send = jest.fn().mockResolvedValue({
      results: [
        {
          title: 'A',
          url: 'https://aws.amazon.com/a',
          text: 'first',
          publishedAt: new Date('2026-02-01T00:00:00Z'),
        },
      ],
    });
    createAgentcoreWebSearchAction({
      actionsRegistry: { register },
      options: {
        maxResults: 3,
        includeDomains: ['aws.amazon.com'],
      },
      client: { send },
    });

    const { action, name } = register.mock.calls[0][0];
    const { output } = await action({
      input: {
        query: 'eks',
        count: 10,
        publishedAfter: '2026-01-01T00:00:00Z',
      },
    });

    expect(name).toBe('agentcore-web-search');
    const command = send.mock.calls[0][0] as InvokeWebSearchCommand;
    expect(command.input).toEqual({
      webSearchId: 'web-search.v1',
      searchQuery: 'eks',
      maxResults: 3,
      filters: {
        domainFilter: { include: ['aws.amazon.com'], exclude: undefined },
        publishedDateFilter: {
          publishedAfter: new Date('2026-01-01T00:00:00Z'),
        },
      },
    });
    expect(output.response).toBe(
      '1. A\nhttps://aws.amazon.com/a\nPublished: 2026-02-01T00:00:00.000Z\nfirst',
    );

    send.mockResolvedValue({ results: [] });
    const empty = await action({ input: { query: 'x' } });
    expect(empty.output.response).toBe('No results found.');
  });
});
