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

/** @internal */
export type StrandsModelProvider = 'bedrock' | 'open-responses';

/** @internal */
export interface StrandsInferenceParameters {
  maxTokens?: number;
  temperature?: number;
  topP?: number;
}

/** @internal */
export interface StrandsBedrockModelConfig extends StrandsInferenceParameters {
  region: string;
  modelId: string;
  profile?: string;
}

/** @internal */
export interface StrandsOpenResponsesModelConfig
  extends StrandsInferenceParameters {
  apiKey: string;
  modelId: string;
  baseUrl?: string;
}

/** @internal */
export type StrandsModelConfig =
  | ({ provider: 'bedrock' } & StrandsBedrockModelConfig)
  | ({ provider: 'open-responses' } & StrandsOpenResponsesModelConfig);

/** @internal */
export type StrandsStateConfig =
  | { type: 'database' }
  | {
      type: 'session-manager';
      storage:
        | {
            type: 's3';
            bucket: string;
            prefix?: string;
            region?: string;
            profile?: string;
          }
        | { type: 'file'; directory: string };
    };

/** @internal */
export type StrandsRuntimeConfig =
  | { type: 'in-process' }
  | {
      type: 'agentcore';
      runtimeArn: string;
      region?: string;
      profile?: string;
    };

/** @internal */
export interface StrandsApprovalConfig {
  /** Globs on action IDs whose calls need approval. */
  required: string[];
  destructive: 'require' | 'skip';
  timeoutMinutes: number;
}

/** @internal */
export interface StrandsAgentConfig {
  /** Absent only when the runtime is `agentcore`. */
  model?: StrandsModelConfig;
  state: StrandsStateConfig;
  runtime: StrandsRuntimeConfig;
  approval: StrandsApprovalConfig;
  tracing: { enabled: boolean };
}
