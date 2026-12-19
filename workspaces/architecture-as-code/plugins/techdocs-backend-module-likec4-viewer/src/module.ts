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
  TechdocsGenerator,
  techdocsGeneratorExtensionPoint,
} from '@backstage/plugin-techdocs-node';
import { LikeC4ViewerGenerator } from './LikeC4ViewerGenerator';

/**
 * TechDocs backend module that publishes the full LikeC4 viewer in each docs
 * site that has a LikeC4 project. It replaces the default generator with one
 * that runs it, then `likec4 build`. Needs `techdocs.generator.runIn: local`.
 *
 * @public
 */
export const techdocsModuleLikeC4Viewer = createBackendModule({
  pluginId: 'techdocs',
  moduleId: 'likec4-viewer',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        generators: techdocsGeneratorExtensionPoint,
      },
      async init({ config, logger, generators }) {
        const runIn =
          config.getOptionalString('techdocs.generator.runIn') ?? 'docker';
        if (runIn !== 'local') {
          logger.error(
            `The LikeC4 viewer module needs techdocs.generator.runIn: local (found '${runIn}'); the viewer is not built`,
          );
          return;
        }
        generators.setTechdocsGenerator(
          LikeC4ViewerGenerator.fromConfig(config, {
            generator: TechdocsGenerator.fromConfig(config, { logger }),
          }),
        );
      },
    });
  },
});
