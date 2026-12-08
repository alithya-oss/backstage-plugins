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
import { DefaultAwsCredentialsManager } from '@backstage/integration-aws-node';
import { BedrockAgentCoreClient } from '@aws-sdk/client-bedrock-agentcore';
import { createAgentcoreWebSearchAction } from './agentcoreWebSearchAction';

/**
 * Registers the `aws-genai:agentcore-web-search` action when
 * `genai.agentcoreWebSearch.region` is configured. Agents opt in with
 * `tools.include: ['aws-genai:agentcore-web-search']`.
 *
 * @public
 */
export const genAiBackendModuleAgentcoreWebSearch = createBackendModule({
  pluginId: 'aws-genai',
  moduleId: 'agentcore-web-search',
  register(reg) {
    reg.registerInit({
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        actionsRegistry: actionsRegistryServiceRef,
      },
      async init({ config, logger, actionsRegistry }) {
        const section = config.getOptionalConfig('genai.agentcoreWebSearch');
        const region = section?.getOptionalString('region');
        if (!section || !region) {
          logger.info(
            'genai.agentcoreWebSearch.region is not set, AgentCore web search action not registered',
          );
          return;
        }
        const credentials = await DefaultAwsCredentialsManager.fromConfig(
          config,
        ).getCredentialProvider({
          accountId: section.getOptionalString('accountId'),
        });
        createAgentcoreWebSearchAction({
          actionsRegistry,
          client: new BedrockAgentCoreClient({
            region,
            credentials: credentials.sdkCredentialProvider,
          }),
          options: {
            maxResults: Math.min(
              Math.max(section.getOptionalNumber('maxResults') ?? 5, 1),
              25,
            ),
            includeDomains: section.getOptionalStringArray('includeDomains'),
            excludeDomains: section.getOptionalStringArray('excludeDomains'),
          },
        });
      },
    });
  },
});
