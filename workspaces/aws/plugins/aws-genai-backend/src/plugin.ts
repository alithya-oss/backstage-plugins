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
  createBackendPlugin,
  coreServices,
} from '@backstage/backend-plugin-api';
import { createRouter } from './service/router';
import { Toolkit } from './tools/Toolkit';
import { DefaultAgentService } from './service/DefaultAgentService';
import {
  agentToolExtensionPoint,
  agentTypeExtensionPoint,
  AgentTypeFactory,
  genaiSourceExtractorsExtensionPoint,
  GenaiSourceExtractor,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import { ToolInterface } from '@langchain/core/tools';
import { DatabaseSessionStore } from './database';
import { McpService } from './service/McpService';
import {
  actionsRegistryServiceRef,
  actionsServiceRef,
} from '@backstage/backend-plugin-api/alpha';
import {
  createCatalogSearchAction,
  createQueryAgentActions,
  createTechDocsReadAction,
  createTechDocsSearchAction,
} from './actions';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { readConfig } from './config/config';

/**
 * @public
 */
export const awsGenAiPlugin = createBackendPlugin({
  pluginId: 'aws-genai',
  register(env) {
    const toolkit = new Toolkit();

    env.registerExtensionPoint(agentToolExtensionPoint, {
      addTools(...tools: ToolInterface[]) {
        tools.forEach(t => {
          console.warn(
            `DEPRECATED: Migrate tool ${t.getName()} to action registry`,
          );
        });
        toolkit.add(...tools);
      },
    });

    const agentTypeFactories: AgentTypeFactory[] = [];

    env.registerExtensionPoint(agentTypeExtensionPoint, {
      addAgentType(factory: AgentTypeFactory) {
        agentTypeFactories.push(factory);
      },
    });

    const sourceExtractors: GenaiSourceExtractor[] = [];
    env.registerExtensionPoint(genaiSourceExtractorsExtensionPoint, {
      addSourceExtractors(...extractors: GenaiSourceExtractor[]) {
        sourceExtractors.push(...extractors);
      },
    });
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        httpRouter: coreServices.httpRouter,
        config: coreServices.rootConfig,
        auth: coreServices.auth,
        discovery: coreServices.discovery,
        httpAuth: coreServices.httpAuth,
        userInfo: coreServices.userInfo,
        database: coreServices.database,
        actionsRegistry: actionsRegistryServiceRef,
        actions: actionsServiceRef,
        catalog: catalogServiceRef,
        auditor: coreServices.auditor,
      },
      async init({
        logger,
        httpRouter,
        config,
        discovery,
        auth,
        httpAuth,
        userInfo,
        database,
        actionsRegistry,
        actions,
        catalog,
        auditor,
      }) {
        const sessionStore = await DatabaseSessionStore.create({
          database,
          skipMigrations: false,
        });

        const agentService = await DefaultAgentService.fromConfig(config, {
          agentTypeFactories,
          toolkit,
          userInfo,
          logger,
          sessionStore,
          actions,
          catalog,
          auditor,
          sourceExtractors,
        });

        const genaiConfig = readConfig(config);

        createQueryAgentActions({ agentService, actionsRegistry });

        if (genaiConfig.registerCoreActions) {
          createCatalogSearchAction({
            discovery,
            auth,
            actionsRegistry,
          });
          createTechDocsReadAction({ discovery, auth, actionsRegistry });
          createTechDocsSearchAction({ discovery, auth, actionsRegistry });
        }

        const mcpService = await McpService.fromConfig(agentService);

        httpRouter.use(
          await createRouter({
            config,
            logger,
            agentService,
            mcpService,
            httpAuth,
          }),
        );
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
        httpRouter.addAuthPolicy({
          path: '/v1/index',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
