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
    /**
     * (Optional) Memory store to use
     */
    memory?: string;

    /**
     * (Optional) Limit the number of graph supersteps
     */
    recursionLimit?: number;

    langfuse?: {
      /**
       * (Required) LangFuse base URL
       */
      baseUrl: number;
      /**
       * (Optional) LangFuse public key
       */
      publicKey: string;
      /**
       * (Optional) LangFuse secret key
       */
      secretKey: string;
      /**
       * (Optional) LangFuse flush batch size
       */
      flushAt?: number;
    };
    agents?: {
      [name: string]: {
        langgraph?: {
          /**
           * (Required) Maximum tokens to retain in context sent to the model
           */
          messagesMaxTokens: number;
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
          /**
           * (Optional) Show the model's reasoning in the chat. Off by default.
           * Bedrock supports it for Claude models, OpenAI through the
           * Responses API, Ollama for models that can think.
           */
          reasoning?: {
            /**
             * (Required) Turns reasoning on for this agent
             */
            enabled: boolean;
            /**
             * (Optional) Tokens the model may spend on reasoning, at least
             * 1024, default 4000. Bedrock only. `maxTokens` must be set and
             * greater than this, and `temperature` must be unset or 1.
             */
            budgetTokens?: number;
            /**
             * (Optional) How hard the model reasons. OpenAI only.
             */
            effort?: 'low' | 'medium' | 'high';
          };
          /**
           * (Optional) Specific configuration for Amazon Bedrock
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
             * (Optional) AWS CLI profile used to authenticate to Amazon Bedrock.
             * Supports SSO, credential_process and static credential profiles.
             * Falls back to the default AWS SDK credential chain when not set.
             */
            profile?: string;
          };
          /**
           * (Optional) Specific configuration for OpenAI
           */
          openai?: {
            /**
             * (Required) OpenAI API key for authentication
             * @visibility secret
             */
            apiKey: string;
            /**
             * (Optional) Name of the OpenAI model to use
             */
            modelName?: string;
            /**
             * (Optional) Base URL of the OpenAI API
             */
            baseUrl?: string;
          };
          /**
           * (Optional) Specific configuration for Ollama
           */
          ollama?: {
            /**
             * (Required) Ollama model name to use
             */
            model: string;
            /**
             * (Required) Base URL of the Ollama API
             */
            baseUrl: string;
          };
        };
      };
    };
  };
}
