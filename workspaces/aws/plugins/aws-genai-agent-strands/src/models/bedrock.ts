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

import { BedrockModel } from '@strands-agents/sdk';
import { fromIni } from '@aws-sdk/credential-providers';
import { StrandsBedrockModelConfig } from '../config';

/**
 * Builds the Bedrock model of an agent. It is built once per agent and reused
 * by every call.
 *
 * Credentials come from the AWS SDK default chain, or from the named profile
 * when one is configured.
 *
 * @internal
 */
export function createBedrockModel(
  config: StrandsBedrockModelConfig,
): BedrockModel {
  return new BedrockModel({
    region: config.region,
    modelId: config.modelId,
    ...(config.maxTokens !== undefined && { maxTokens: config.maxTokens }),
    ...(config.temperature !== undefined && {
      temperature: config.temperature,
    }),
    ...(config.topP !== undefined && { topP: config.topP }),
    ...(config.profile && {
      clientConfig: { credentials: fromIni({ profile: config.profile }) },
    }),
  });
}
