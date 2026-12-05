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

import { ConfigReader } from '@backstage/config';
import { readSearchIndexes } from './config';

describe('readSearchIndexes', () => {
  it('lists the configured indexes', () => {
    const config = new ConfigReader({
      genai: {
        search: {
          indexes: [
            { type: 'techdocs', title: 'Docs', actions: ['search-techdocs'] },
            { type: 'adr' },
          ],
        },
      },
    });

    expect(readSearchIndexes(config)).toEqual([
      { type: 'techdocs', title: 'Docs', actions: ['search-techdocs'] },
      { type: 'adr', title: 'adr', actions: [] },
    ]);
  });

  it.each([{}, { genai: {} }, { genai: { search: {} } }])(
    'returns the indexes covered by the built-in actions when none is configured',
    data => {
      expect(readSearchIndexes(new ConfigReader(data))).toEqual([
        {
          type: 'software-catalog',
          title: 'Software Catalog',
          actions: ['search-catalog'],
        },
        {
          type: 'techdocs',
          title: 'TechDocs',
          actions: ['search-techdocs', 'read-techdocs'],
        },
      ]);
    },
  );
});
