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

import createDOMPurify from 'dompurify';
import { fenceSingleHtml, fenceVariantsHtml, imageHtml } from './d2Fixtures';

// Mirrors the options of the TechDocs reader sanitizer
// (plugins/techdocs/src/reader/transformers/html/transformer.ts). When the
// reader changes them, this test shows whether the addon is still needed.
function sanitizeLikeTheReader(html: string) {
  return createDOMPurify().sanitize(`<html><body>${html}</body></html>`, {
    ADD_TAGS: ['link', 'meta'],
    FORBID_TAGS: ['style'],
    ADD_ATTR: ['http-equiv', 'content', 'dominant-baseline'],
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    CUSTOM_ELEMENT_HANDLING: {
      tagNameCheck: undefined,
      attributeNameCheck: undefined,
    },
  }) as unknown as HTMLElement;
}

describe('D2 output through the reader sanitizer', () => {
  it.each([
    ['fence-variants', fenceVariantsHtml],
    ['fence-single', fenceSingleHtml],
    ['image', imageHtml],
  ])('keeps the SVG structure of %s and removes only the style', (_, html) => {
    expect(html).toContain('<style');

    const dom = sanitizeLikeTheReader(html);
    const outer = dom.querySelector('.d2 svg[viewBox]');

    expect(dom.querySelectorAll('style')).toHaveLength(0);
    expect(outer).not.toBeNull();
    expect(outer!.querySelectorAll('rect, path, text').length).toBeGreaterThan(
      0,
    );
    expect(dom.querySelector('[class*="fill-N"]')).not.toBeNull();
  });

  it('keeps both theme variants', () => {
    const dom = sanitizeLikeTheReader(fenceVariantsHtml);

    expect(dom.querySelectorAll('.d2 > .d2-light > svg')).toHaveLength(1);
    expect(dom.querySelectorAll('.d2 > .d2-dark > svg')).toHaveLength(1);
  });
});
