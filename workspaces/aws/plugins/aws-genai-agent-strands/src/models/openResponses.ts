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

import { OpenAIModel } from '@strands-agents/sdk/models/openai';
import { StrandsOpenResponsesModelConfig } from '../config';

/**
 * Builds the Open Responses model of an agent: the Responses API of OpenAI,
 * or of any gateway that implements it when `baseUrl` is set.
 *
 * The API key is handed to the client and nowhere else: it is not logged and
 * not part of what `describeModel` returns.
 *
 * @internal
 */
export function createOpenResponsesModel(
  config: StrandsOpenResponsesModelConfig,
): OpenAIModel {
  return new OpenAIModel({
    api: 'responses',
    apiKey: config.apiKey,
    modelId: config.modelId,
    ...(config.maxTokens !== undefined && { maxTokens: config.maxTokens }),
    ...(config.temperature !== undefined && {
      temperature: config.temperature,
    }),
    ...(config.topP !== undefined && { topP: config.topP }),
    ...(config.baseUrl && { clientConfig: { baseURL: config.baseUrl } }),
  });
}
