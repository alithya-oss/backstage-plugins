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

import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { RiFileListLine } from '@remixicon/react';
import { changelogApiRef } from './api';
import { ChangelogClient } from './api/ChangelogClient';
import { isChangelogAvailable } from './util/constants';

const changelogApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: changelogApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new ChangelogClient({ discoveryApi, fetchApi }),
    }),
});

const changelogEntityCard = EntityCardBlueprint.make({
  params: {
    filter: isChangelogAvailable,
    loader: () => import('./components').then(m => <m.ChangelogCard />),
  },
});

const changelogEntityContent = EntityContentBlueprint.make({
  params: {
    path: 'changelog',
    title: 'Changelog',
    filter: isChangelogAvailable,
    loader: () => import('./components').then(m => <m.ChangelogContent />),
  },
});

/**
 * The Changelog plugin for the new frontend system.
 *
 * @public
 */
export default createFrontendPlugin({
  pluginId: 'changelog',
  title: 'Changelog',
  icon: <RiFileListLine />,
  extensions: [changelogApi, changelogEntityCard, changelogEntityContent],
});
