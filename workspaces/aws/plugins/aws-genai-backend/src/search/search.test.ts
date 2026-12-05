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

import { ActionsServiceAction } from '@backstage/backend-plugin-api/alpha';
import { SearchIndexConfig } from '../config/config';
import { applySearchIndexScope } from './searchIndexScope';
import { describeSearchIndexes } from './describeSearchIndexes';

const indexes: SearchIndexConfig[] = [
  { type: 'software-catalog', title: 'Catalog', actions: ['search-catalog'] },
  {
    type: 'techdocs',
    title: 'TechDocs',
    actions: ['search-techdocs', 'read-techdocs', 'search-all'],
  },
  { type: 'adr', title: 'ADR', actions: ['search-all'] },
];

function action(name: string, properties: Record<string, any> = {}) {
  return {
    id: `plugin:${name}`,
    name,
    schema: {
      input: { type: 'object', properties, required: ['query'] },
      output: {},
    },
  } as unknown as ActionsServiceAction;
}

const typesArgument = { type: 'array', items: { type: 'string' } };

const actions = [
  action('search-catalog', { query: {}, types: typesArgument }),
  action('search-techdocs', { query: {}, types: typesArgument }),
  action('read-techdocs', { location: {} }),
  action('search-all', { query: {}, types: typesArgument }),
  action('other', { foo: {} }),
];

const names = (list: ActionsServiceAction[]) => list.map(a => a.name);

describe('describeSearchIndexes', () => {
  it('lists the configured indexes', () => {
    expect(
      describeSearchIndexes(indexes, ['search-catalog', 'search-techdocs']),
    ).toEqual([
      { type: 'software-catalog', title: 'Catalog', covered: true },
      { type: 'techdocs', title: 'TechDocs', covered: true },
      { type: 'adr', title: 'ADR', covered: false },
    ]);
  });

  it('reports an index no allowed tool covers', () => {
    expect(
      describeSearchIndexes(indexes, ['search-catalog']).map(i => i.covered),
    ).toEqual([true, false, false]);
  });
});

describe('applySearchIndexScope', () => {
  it('changes nothing when the field is absent', () => {
    expect(applySearchIndexScope(actions, indexes, undefined)).toBe(actions);
  });

  it('withholds a tool bound to a disabled index', () => {
    const result = applySearchIndexScope(actions, indexes, [
      'software-catalog',
    ]);

    expect(names(result)).toEqual(['search-catalog', 'other']);
  });

  it('narrows a multi-index tool to the enabled index', () => {
    const result = applySearchIndexScope(actions, indexes, ['adr']);
    const narrowed = result.find(a => a.name === 'search-all')!;
    const types = (narrowed.schema.input.properties as any).types;

    expect(types.items.enum).toEqual(['adr']);
    expect(types.default).toEqual(['adr']);
    expect(narrowed.schema.input.required).toEqual(['query', 'types']);
    expect(names(result)).toEqual(['search-all', 'other']);
  });

  it('keeps every enabled index a narrowed tool declares', () => {
    const result = applySearchIndexScope(actions, indexes, ['techdocs', 'adr']);
    const types = (
      result.find(a => a.name === 'search-all')!.schema.input.properties as any
    ).types;

    expect(types.items.enum).toEqual(['techdocs', 'adr']);
  });

  it('does not offer a disabled index to the agent', () => {
    const result = applySearchIndexScope(actions, indexes, ['techdocs']);
    const types = (
      result.find(a => a.name === 'search-all')!.schema.input.properties as any
    ).types;

    expect(types.items.enum).toEqual(['techdocs']);
    expect(types.items.enum).not.toContain('adr');
  });

  it('withholds every search tool when no index is enabled', () => {
    expect(names(applySearchIndexScope(actions, indexes, []))).toEqual([
      'other',
    ]);
  });

  it('withholds a partly disabled tool that takes no index argument', () => {
    const multi: SearchIndexConfig[] = [
      { type: 'a', title: 'A', actions: ['read'] },
      { type: 'b', title: 'B', actions: ['read'] },
    ];
    const read = [action('read', { location: {} })];

    expect(applySearchIndexScope(read, multi, ['a'])).toEqual([]);
    expect(applySearchIndexScope(read, multi, ['a', 'b'])).toEqual(read);
  });

  it('does not modify the actions it was given', () => {
    const before = JSON.stringify(actions);

    applySearchIndexScope(actions, indexes, ['adr']);

    expect(JSON.stringify(actions)).toBe(before);
  });
});
