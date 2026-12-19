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

import { createBackendModule } from '@backstage/backend-plugin-api';
import {
  AgentConfig,
  AgentType,
  agentTypeExtensionPoint,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import { readStrandsAgentConfig } from './config';

/**
 * Backend module that registers the `strands` agent type.
 *
 * @public
 */
export const genAiPluginForBackstageModuleStrandsAgent = createBackendModule({
  pluginId: 'aws-genai',
  moduleId: 'agent-strands',
  register(reg) {
    reg.registerInit({
      deps: {
        agentType: agentTypeExtensionPoint,
      },
      async init({ agentType }) {
        agentType.addAgentType({
          create: async (agentConfig: AgentConfig): Promise<AgentType> => {
            // Fails startup for this agent, naming the agent and the key.
            readStrandsAgentConfig(agentConfig.name, agentConfig.config);
            // The runtimes are added by the following tasks.
            throw new Error(
              `Agent '${agentConfig.name}': the strands agent type has no runtime yet`,
            );
          },

          getTypeName: () => 'strands',
        });
      },
    });
  },
});
