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

export interface Config {
  genai?: {
    agents?: {
      [name: string]: {
        /**
         * (Optional) Settings of an agent whose `type` is `strands`
         */
        strands?: {
          /**
           * (Optional) Model the agent runs on. Required unless the runtime
           * is `agentcore`, where the remote agent owns its model.
           */
          model?: {
            /**
             * (Required) Model provider
             */
            provider: 'bedrock' | 'open-responses';
            /**
             * (Optional) Amazon Bedrock settings, required when the provider
             * is `bedrock`
             */
            bedrock?: {
              /**
               * (Required) Region to use to access Amazon Bedrock API
               */
              region: string;
              /**
               * (Required) Amazon Bedrock model ID to use
               * @see https://docs.aws.amazon.com/bedrock/latest/userguide/models-supported.html
               */
              modelId: string;
              /**
               * (Optional) AWS CLI profile used to authenticate to Amazon
               * Bedrock. Falls back to the default AWS SDK credential chain.
               */
              profile?: string;
              /**
               * (Optional) Maximum tokens that will be returned by the model
               */
              maxTokens?: number;
              /**
               * (Optional) Model temperature
               */
              temperature?: number;
              /**
               * (Optional) Model topP
               */
              topP?: number;
            };
            /**
             * (Optional) Open Responses settings, required when the provider
             * is `open-responses`
             */
            openResponses?: {
              /**
               * (Required) API key for authentication
               * @visibility secret
               */
              apiKey: string;
              /**
               * (Required) Model ID to use
               */
              modelId: string;
              /**
               * (Optional) Base URL of the API. Defaults to the OpenAI API.
               */
              baseUrl?: string;
              /**
               * (Optional) Maximum tokens that will be returned by the model
               */
              maxTokens?: number;
              /**
               * (Optional) Model temperature
               */
              temperature?: number;
              /**
               * (Optional) Model topP
               */
              topP?: number;
            };
          };
          /**
           * (Optional) Where the conversation state is kept. Defaults to the
           * plugin database. Not allowed with the `agentcore` runtime.
           */
          state?: {
            /**
             * (Optional) `database` (default) or `session-manager`
             */
            type?: 'database' | 'session-manager';
            /**
             * (Optional) Required when the type is `session-manager`
             */
            sessionManager?: {
              /**
               * (Required) Storage of the session snapshots
               */
              storage: 's3' | 'file';
              s3?: {
                /**
                 * (Required) Bucket that holds the snapshots
                 */
                bucket: string;
                /**
                 * (Optional) Key prefix inside the bucket
                 */
                prefix?: string;
                /**
                 * (Optional) Region of the bucket
                 */
                region?: string;
                /**
                 * (Optional) AWS CLI profile used to access the bucket
                 */
                profile?: string;
              };
              file?: {
                /**
                 * (Required) Directory that holds the snapshots
                 */
                directory: string;
              };
            };
          };
          /**
           * (Optional) Where the agent runs. Defaults to `in-process`.
           */
          runtime?: {
            /**
             * (Optional) `in-process` (default) or `agentcore`
             */
            type?: 'in-process' | 'agentcore';
            /**
             * (Optional) Required when the type is `agentcore`
             */
            agentcore?: {
              /**
               * (Required) ARN of the deployed Amazon Bedrock AgentCore Runtime
               */
              runtimeArn: string;
              /**
               * (Optional) Region of the runtime
               */
              region?: string;
              /**
               * (Optional) AWS CLI profile used to call the runtime
               */
              profile?: string;
            };
          };
          /**
           * (Optional) Tool approval settings
           */
          approval?: {
            /**
             * (Optional) Globs on action IDs whose calls need approval
             */
            required?: string[];
            /**
             * (Optional) `require` (default) gates destructive actions,
             * `skip` does not
             */
            destructive?: 'require' | 'skip';
            /**
             * (Optional) Minutes before a pending approval expires, default 30
             */
            timeoutMinutes?: number;
          };
          /**
           * (Optional) OpenTelemetry tracing
           */
          tracing?: {
            /**
             * (Optional) Turns tracing on, default false
             */
            enabled?: boolean;
          };
        };
      };
    };
  };
}
