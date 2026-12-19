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
import {
  AgentConfig,
  AgentType,
  agentTypeExtensionPoint,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import { actionsServiceRef } from '@backstage/backend-plugin-api/alpha';
import { resolvePackagePath } from '@backstage/backend-plugin-api';
import type { ToolInterface } from '@langchain/core/tools';
import { StrandsAgentType } from './StrandsAgentType';
import { DatabaseSnapshotStorage } from './state';

const migrationsDir = resolvePackagePath(
  '@alithya-oss/backstage-plugins-aws-genai-agent-strands',
  'migrations',
);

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
        logger: coreServices.logger,
        database: coreServices.database,
        actions: actionsServiceRef,
      },
      async init({ agentType, logger, database, actions }) {
        const db = await database.getClient();
        if (!database.migrations?.skip) {
          await db.migrate.latest({
            directory: migrationsDir,
            // Own table: the plugin's other migrations share this database.
            tableName: 'knex_migrations_strands',
          });
        }
        const snapshotStorage = new DatabaseSnapshotStorage(db);

        agentType.addAgentType({
          create: async (
            agentConfig: AgentConfig,
            tools: ToolInterface[],
          ): Promise<AgentType> =>
            // Fails startup for this agent, naming the agent and the key.
            StrandsAgentType.fromConfig(agentConfig, {
              logger,
              actions,
              tools,
              snapshotStorage,
            }),

          getTypeName: () => 'strands',
        });
      },
    });
  },
});
