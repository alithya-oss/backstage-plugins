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
import { screen } from 'shadow-dom-testing-library';
import { TechDocsAddonTester } from '@backstage/plugin-techdocs-addons-test-utils';
import { techDocsLikeC4AddonModule } from './index';
import { LikeC4Addon } from './legacy';

beforeAll(() => {
  // jsdom does not implement scrollIntoView, which the reader page calls.
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
});

describe('LikeC4 addon', () => {
  it('is a frontend module for the techdocs plugin', () => {
    expect(techDocsLikeC4AddonModule.$$type).toBe('@backstage/FrontendModule');
    expect(techDocsLikeC4AddonModule.pluginId).toBe('techdocs');
  });

  it('leaves the page content unchanged in the classic reader', async () => {
    await TechDocsAddonTester.buildAddonsInTechDocs([<LikeC4Addon />])
      .withDom(<body>TEST_CONTENT</body>)
      .renderWithEffects();

    expect(await screen.findByShadowText('TEST_CONTENT')).toBeInTheDocument();
  });
});
