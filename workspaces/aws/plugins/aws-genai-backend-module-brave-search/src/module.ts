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
import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { createBraveSearchAction } from './braveSearchAction';

/**
 * Registers the `aws-genai:brave-web-search` action when
 * `genai.braveSearch.apiKey` is configured. Agents opt in with
 * `tools.include: ['aws-genai:brave-web-search']`.
 *
 * @public
 */
export const genAiBackendModuleBraveSearch = createBackendModule({
  pluginId: 'aws-genai',
  moduleId: 'brave-search',
  register(reg) {
    reg.registerInit({
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        actionsRegistry: actionsRegistryServiceRef,
      },
      async init({ config, logger, actionsRegistry }) {
        const section = config.getOptionalConfig('genai.braveSearch');
        const apiKey = section?.getOptionalString('apiKey');
        if (!section || !apiKey) {
          logger.info(
            'genai.braveSearch.apiKey is not set, Brave web search action not registered',
          );
          return;
        }
        createBraveSearchAction({
          actionsRegistry,
          options: {
            apiKey,
            baseUrl:
              section.getOptionalString('baseUrl') ??
              'https://api.search.brave.com/res/v1',
            maxResults: Math.min(
              Math.max(section.getOptionalNumber('maxResults') ?? 5, 1),
              20,
            ),
          },
        });
      },
    });
  },
});
