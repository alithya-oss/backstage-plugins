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
     * (Optional) Whether to register actions for core Backstage functions
     */
    registerCoreActions?: boolean;

    /**
     * (Optional) Search related settings
     */
    search?: {
      /**
       * (Optional) The Backstage search indexes the agents' tools may read.
       * Backstage cannot enumerate the indexes a search backend has collators
       * for, so they are declared here. Defaults to the indexes covered by the
       * built-in search actions: `software-catalog` and `techdocs`.
       */
      indexes?: Array<{
        /**
         * (Required) Search index type, as the collator declares it
         */
        type: string;
        /**
         * (Optional) Human-readable title. Defaults to the type
         */
        title?: string;
        /**
         * (Optional) Registry actions that read this index
         */
        actions?: string[];
      }>;
    };

    agents?: {
      [name: string]: {
        /**
         * (Required) Description of the agents purpose
         */
        description: string;
        /**
         * (Required) System prompt for the agent
         */
        prompt: string;
        /**
         * (Optional) List of registry actions the agent has access to
         */
        actions?: string[];
        /**
         * (Optional) List of tools the agent has access to
         */
        tools?: string[];
        /**
         * (Optional) Params that will be passed to the agent type for this agent
         */
        params?: any;
      };
    };
  };
}
