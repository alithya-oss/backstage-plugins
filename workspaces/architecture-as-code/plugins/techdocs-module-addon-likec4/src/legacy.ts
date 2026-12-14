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

import { createPlugin } from '@backstage/core-plugin-api';
import {
  TechDocsAddonLocations,
  createTechDocsAddonExtension,
} from '@backstage/plugin-techdocs-react';
import { LikeC4AddonContent } from './LikeC4Addon';

const techDocsModuleAddonLikeC4Plugin = createPlugin({
  id: 'techdocs-module-addon-likec4',
});

/**
 * Classic frontend system installation of the LikeC4 addon. Register it as a child
 * of `TechDocsAddons`.
 *
 * @public
 */
export const LikeC4Addon = techDocsModuleAddonLikeC4Plugin.provide(
  createTechDocsAddonExtension({
    name: 'LikeC4',
    location: TechDocsAddonLocations.Content,
    component: LikeC4AddonContent,
  }),
);
