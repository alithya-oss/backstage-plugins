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

// Test-only file access: the fixtures are read from disk.
// eslint-disable-next-line no-restricted-imports
import fs from 'fs';
// eslint-disable-next-line no-restricted-imports
import path from 'path';
import createPurify from 'dompurify';
import { groupViewElements } from './lib/views';

// Real `mkdocs-likec4` output (see scripts/capture-fixtures.sh), passed through
// DOMPurify with the options of the TechDocs reader
// (plugins/techdocs/src/reader/transformers/html/transformer.ts). A change in
// the reader or in mkdocs-likec4 that breaks the addon fails here.
const readerOptions = (tagName?: string, attributeName?: string) => ({
  ADD_TAGS: ['link', 'meta'],
  FORBID_TAGS: ['style'],
  ADD_ATTR: ['http-equiv', 'content', 'dominant-baseline'],
  WHOLE_DOCUMENT: true,
  RETURN_DOM: true as const,
  CUSTOM_ELEMENT_HANDLING: {
    tagNameCheck: tagName ? new RegExp(tagName) : undefined,
    attributeNameCheck: attributeName ? new RegExp(attributeName) : undefined,
  },
});

const sanitize = (
  html: string,
  options: ReturnType<typeof readerOptions>,
): Element => {
  const result = createPurify().sanitize(html, options);
  if (!result) throw new Error('The sanitizer returned nothing');
  return result;
};

const fixture = (name: string) =>
  fs.readFileSync(path.join(__dirname, '__fixtures__', name), 'utf8');

const TAG = '^(likec4|fx)-view$';
const ATTRIBUTES =
  '^(view-id|browser|dynamic-variant|color-scheme|data-likec4-auto-scheme)$';

const sites: Array<{ file: string; tag: string; project?: string }> = [
  { file: 'root-site.html', tag: 'likec4-view' },
  { file: 'project-site.html', tag: 'fx-view', project: 'fx' },
];

describe('sanitizer contract', () => {
  it.each(sites)('$file: views are removed without the settings', site => {
    const html = fixture(site.file);
    expect(html).toContain(`<${site.tag} view-id="index"`);

    const sanitized = sanitize(html, readerOptions());

    expect(sanitized.querySelectorAll(site.tag)).toHaveLength(0);
    expect(sanitized.querySelectorAll('script')).toHaveLength(0);
  });

  it.each(sites)('$file: views are kept with the documented settings', site => {
    const sanitized = sanitize(
      fixture(site.file),
      readerOptions(TAG, ATTRIBUTES),
    );

    const views = Array.from(sanitized.querySelectorAll<HTMLElement>(site.tag));
    expect(views.map(v => v.getAttribute('view-id'))).toEqual([
      'index',
      'detail',
    ]);
    expect(views[0].hasAttribute('data-likec4-auto-scheme')).toBe(true);
    // The addon finds them and derives the project from the tag.
    expect(groupViewElements(views)).toEqual([
      { project: site.project, elements: views },
    ]);
  });
});
