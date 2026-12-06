/*
 * Copyright 2026 Alithya
 *
 * Licensed under the Mozilla Public License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     https://www.mozilla.org/en-US/MPL/2.0/
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { createExtensionTester } from '@backstage/frontend-test-utils';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import changelogPlugin from './plugin';

const entity = (annotations: Record<string, string>) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'sample', annotations },
});

describe('changelog new frontend system plugin', () => {
  it('registers the api, card and content extensions, filtered on the annotation', () => {
    expect(changelogPlugin.pluginId).toBe('changelog');
    expect(changelogPlugin.getExtension('api:changelog')).toBeDefined();
    expect(
      changelogPlugin.getExtension('entity-content:changelog'),
    ).toBeDefined();

    const card = changelogPlugin.getExtension('entity-card:changelog');
    const filter = createExtensionTester(card).get(
      EntityCardBlueprint.dataRefs.filterFunction,
    );
    expect(
      filter?.(entity({ 'changelog-file-ref': 'url:https://x.test/C.md' })),
    ).toBe(true);
    expect(filter?.(entity({}))).toBe(false);
  });
});
