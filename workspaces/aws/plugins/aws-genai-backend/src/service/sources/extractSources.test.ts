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
import { mockServices } from '@backstage/backend-test-utils';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { GenaiSourceExtractor } from '@alithya-oss/backstage-plugins-aws-genai-node';
import { builtInSourceExtractors, extractSources } from '.';

function streamOf(events: ChatEvent[]) {
  return new ReadableStream<ChatEvent>({
    start(controller) {
      events.forEach(event => controller.enqueue(event));
      controller.close();
    },
  });
}

async function read(stream: ReadableStream<ChatEvent>) {
  const events: ChatEvent[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return events;
    }
    events.push(value);
  }
}

const ids: Record<string, string> = {
  'search-techdocs': 'aws-genai:search-techdocs',
  'read-techdocs': 'aws-genai:read-techdocs',
  'search-catalog': 'aws-genai:search-catalog',
  'get-catalog-entity': 'catalog:get-catalog-entity',
  'query-catalog-entities': 'catalog:query-catalog-entities',
};

function call(name: string, input: unknown, output: unknown, id = 'c1') {
  return [
    { type: 'ToolEvent', id, name, input: JSON.stringify(input) },
    {
      type: 'ToolResultEvent',
      id,
      output: typeof output === 'string' ? output : JSON.stringify(output),
      isError: false,
    },
  ] as ChatEvent[];
}

function run(
  events: ChatEvent[],
  extractors: GenaiSourceExtractor[] = builtInSourceExtractors,
  logger = mockServices.logger.mock(),
) {
  return read(
    extractSources(streamOf(events), {
      extractors,
      logger,
      resolveActionId: async name => ids[name],
    }),
  );
}

function sourcesOf(events: ChatEvent[]) {
  return events.flatMap(e => (e.type === 'SourceEvent' ? [e] : []));
}

describe('extractSources', () => {
  it('finds TechDocs pages in a search and the page that was read, after their results', async () => {
    const events = await run([
      ...call(
        'search-techdocs',
        { query: 'deploy' },
        {
          output: {
            results: [
              {
                location: '/docs/default/component/a/deploy/',
                title: 'Deploying A',
                text: 'How to   deploy\nA.',
              },
              { location: `${'java'}script:alert(1)`, title: 'Bad', text: 'x' },
            ],
          },
        },
      ),
      ...call(
        'read-techdocs',
        { location: '/docs/default/component/b/' },
        {
          content: '# B',
        },
        'c2',
      ),
    ]);

    expect(events.map(e => e.type)).toEqual([
      'ToolEvent',
      'ToolResultEvent',
      'SourceEvent',
      'SourceEvent',
      'ToolEvent',
      'ToolResultEvent',
      'SourceEvent',
    ]);
    expect(sourcesOf(events)).toEqual([
      {
        type: 'SourceEvent',
        id: 'techdocs:/docs/default/component/a/deploy/',
        kind: 'techdocs',
        title: 'Deploying A',
        url: '/docs/default/component/a/deploy/',
        snippet: 'How to deploy A.',
        toolCallId: 'c1',
      },
      // A scheme that is not http(s) is kept as text, never as a link.
      {
        type: 'SourceEvent',
        id: 'techdocs:Bad',
        kind: 'techdocs',
        title: 'Bad',
        snippet: 'x',
        toolCallId: 'c1',
      },
      {
        type: 'SourceEvent',
        id: 'techdocs:/docs/default/component/b/',
        kind: 'techdocs',
        title: 'b',
        url: '/docs/default/component/b/',
        toolCallId: 'c2',
      },
    ]);
  });

  it('finds catalog entities in a lookup, a query and a search, once each', async () => {
    const entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'payments', description: 'Takes money' },
    };
    const events = await run([
      ...call('get-catalog-entity', { name: 'payments' }, entity),
      ...call(
        'query-catalog-entities',
        {},
        {
          output: {
            items: [
              entity,
              {
                kind: 'API',
                metadata: { name: 'pay-api', namespace: 'prod', title: 'Pay' },
              },
            ],
          },
        },
        'c2',
      ),
      ...call(
        'search-catalog',
        { query: 'pay' },
        {
          output: {
            response: JSON.stringify({
              results: [
                {
                  document: {
                    title: 'payments',
                    location: '/catalog/default/component/payments',
                  },
                },
                { document: { title: 'other', location: '/elsewhere' } },
              ],
            }),
          },
        },
        'c3',
      ),
    ]);

    expect(
      sourcesOf(events).map(e => [e.title, e.entityRef, e.toolCallId]),
    ).toEqual([
      ['payments', 'component:default/payments', 'c1'],
      ['Pay', 'api:prod/pay-api', 'c2'],
    ]);
    expect(sourcesOf(events)[0]).toMatchObject({
      kind: 'catalog',
      snippet: 'Takes money',
    });
  });

  it('skips failed calls, unknown tools and output it cannot read', async () => {
    const events = await run([
      { type: 'ToolEvent', id: 'c1', name: 'search-techdocs', input: '{}' },
      { type: 'ToolResultEvent', id: 'c1', output: 'boom', isError: true },
      ...call('other', {}, { results: [{ location: '/x', title: 'X' }] }, 'c2'),
      ...call('search-techdocs', {}, 'not json', 'c3'),
      ...call('get-catalog-entity', {}, { nothing: true }, 'c4'),
    ]);

    expect(sourcesOf(events)).toEqual([]);
  });

  it('keeps the run going when an extractor throws, and logs it at warn', async () => {
    const logger = mockServices.logger.mock();
    const events = await run(
      [
        ...call('search-techdocs', {}, { results: [] }),
        { type: 'ChunkEvent', token: 'answer' },
      ],
      [
        {
          tools: ['aws-genai:*'],
          extract: () => {
            throw new Error('broken');
          },
        },
        {
          tools: ['aws-genai:search-*'],
          extract: async () => [{ kind: 'web', title: 'Fine' }],
        },
      ],
      logger,
    );

    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('broken'));
    expect(events.map(e => e.type)).toEqual([
      'ToolEvent',
      'ToolResultEvent',
      'SourceEvent',
      'ChunkEvent',
    ]);
  });

  it('matches by tool name when the action is unknown, and reads a resumed call it did not see start', async () => {
    const extractor: GenaiSourceExtractor = {
      tools: ['my-*'],
      extract: ({ toolName, actionId, input }) => [
        {
          kind: 'web',
          title: `${toolName}/${actionId ?? 'none'}/${JSON.stringify(input)}`,
          url: 'https://example.com/a',
        },
      ],
    };
    const events = await read(
      extractSources(
        streamOf([
          ...call('my-tool', {}, {}).slice(1),
          ...call('my-tool', { a: 1 }, {}, 'c2'),
        ]),
        {
          extractors: [extractor],
          logger: mockServices.logger.mock(),
          known: [{ id: 'c1', name: 'my-tool', input: '{"q":1}' }],
        },
      ),
    );

    // The second call cites the same address, so it is listed once.
    expect(sourcesOf(events).map(e => e.title)).toEqual([
      'my-tool/none/{"q":1}',
    ]);
  });
});
