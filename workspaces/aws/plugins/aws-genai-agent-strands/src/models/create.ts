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

import type { Model } from '@strands-agents/sdk';
import { StrandsModelConfig } from '../config';
import { createBedrockModel } from './bedrock';
import { createOpenResponsesModel } from './openResponses';

/**
 * Builds the SDK model for an agent's model configuration.
 *
 * @internal
 */
export function createModel(config: StrandsModelConfig): Model {
  switch (config.provider) {
    case 'bedrock':
      return createBedrockModel(config);
    case 'open-responses':
      return createOpenResponsesModel(config);
    default:
      throw new Error(
        `The '${
          (config as { provider: string }).provider
        }' model provider is not supported`,
      );
  }
}
