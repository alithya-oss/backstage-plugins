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
     * (Optional) Amazon Bedrock AgentCore Web Search action, registered as
     * `aws-genai:agentcore-web-search`
     */
    agentcoreWebSearch?: {
      /**
       * (Required) AWS Region of the Web Search API, such as us-west-2. The
       * API is only available in some Regions.
       */
      region: string;
      /**
       * (Optional) ID of an account listed under `aws.accounts` whose
       * credentials are used. Defaults to the `aws.mainAccount` credentials.
       */
      accountId?: string;
      /**
       * (Optional) Maximum number of results returned per call, 1-25. Defaults to 5.
       */
      maxResults?: number;
      /**
       * (Optional) Domains the search is restricted to. A root domain also
       * matches its subdomains. Cannot be changed by the model.
       */
      includeDomains?: string[];
      /**
       * (Optional) Domains removed from the results. Cannot be changed by the model.
       */
      excludeDomains?: string[];
    };
  };
}
