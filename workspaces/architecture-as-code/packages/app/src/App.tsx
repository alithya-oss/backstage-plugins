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
import { Navigate } from 'react-router-dom';
import { createApp } from '@backstage/frontend-defaults';
import {
  createFrontendModule,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import searchPlugin from '@backstage/plugin-search/alpha';
import techdocsPlugin from '@backstage/plugin-techdocs/alpha';
import { techDocsD2AddonModule } from '@alithya-oss/backstage-plugin-techdocs-module-addon-d2';
import { techDocsLikeC4AddonModule } from '@alithya-oss/backstage-plugin-techdocs-module-addon-likec4';

// Sends the root URL to the catalog, as the dev app has no home page.
const homeRedirectModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    PageBlueprint.make({
      name: 'home-redirect',
      params: {
        path: '/',
        noHeader: true,
        loader: async () => <Navigate to="/catalog" replace />,
      },
    }),
  ],
});

export default createApp({
  features: [
    homeRedirectModule,
    catalogPlugin,
    searchPlugin,
    techdocsPlugin,
    techDocsD2AddonModule,
    techDocsLikeC4AddonModule,
  ],
});
