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
import { contextFromLocation, surfaceForPath } from './surfaces';

describe('surfaces', () => {
  it('maps paths to surfaces, entity pages first, honouring configured routes', () => {
    expect(surfaceForPath('/search')).toBe('search');
    expect(surfaceForPath('/catalog')).toBe('catalog');
    expect(surfaceForPath('/catalog/default/component/x')).toBe('entity');
    expect(surfaceForPath('/catalog/default/component/x/docs')).toBe('entity');
    expect(surfaceForPath('/catalog/default/component')).toBeUndefined();
    expect(surfaceForPath('/catalog-import')).toBeUndefined();
    expect(surfaceForPath('/aws-genai-assistant/general')).toBeUndefined();
    expect(surfaceForPath('/search', ['/catalog'])).toBeUndefined();
    expect(surfaceForPath('/docs/x', ['/docs/:x'])).toBe('catalog');
  });
  it('builds the context from the location, dropping unknown filters and truncating', () => {
    expect(
      contextFromLocation('entity', {
        pathname: '/catalog/Default/Component/payments/docs',
        search: '',
      }),
    ).toEqual({ kind: 'entity', entityRef: 'component:default/payments' });
    expect(
      contextFromLocation('search', {
        pathname: '/search',
        search: `?query=${'x'.repeat(
          600,
        )}&filters[kind]=component&filters[secret]=1&filters[tags][]=a&filters[tags][]=b`,
      }),
    ).toEqual({
      kind: 'search',
      searchTerm: 'x'.repeat(500),
      filters: { kind: ['component'], tags: ['a', 'b'] },
    });
    expect(
      contextFromLocation('search', { pathname: '/search', search: '' }),
    ).toEqual({ kind: 'search' });
    expect(
      contextFromLocation('catalog', {
        pathname: '/catalog',
        search: '?filters[kind]=component&filters[user]=all',
      }),
    ).toEqual({
      kind: 'catalog',
      filters: { kind: ['component'], user: ['all'] },
    });
    expect(
      contextFromLocation('catalog', { pathname: '/catalog', search: '' }),
    ).toEqual({ kind: 'catalog' });
  });
});
