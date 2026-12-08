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
     * (Optional) Limits applied to the chat
     */
    chat?: {
      /**
       * (Optional) Largest tool output, in bytes, that is streamed to the
       * client and stored with the conversation. Longer outputs are cut and
       * marked as truncated. The model still receives the full output.
       * Defaults to 65536.
       */
      maxToolOutputBytes?: number;
      /**
       * (Optional) Most characters of reasoning text stored per answer. The
       * client still receives all of it while the answer streams. Defaults to
       * 16000.
       */
      maxReasoningChars?: number;
    };
    /**
     * (Optional) Chat modal settings
     */
    chatModal?: {
      /**
       * (Optional) Keys of entity annotations that may be shown to the agent
       * when a conversation is opened from an entity page. Entities are read
       * with the permissions of the user, and no annotation outside this list
       * is shown. Defaults to none.
       */
      contextAnnotations?: string[];
    };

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
         * (Optional) Bare names of the registry actions the agent has access
         * to.
         *
         * @deprecated Use `tools.include`. A bare name is mapped to the unique
         * registry action ID ending in that name. Ignored when `tools` is an
         * object.
         */
        actions?: string[];
        /**
         * (Optional) Tools the agent has access to. As a list, the built-in
         * toolkit tools, such as `agent:<name>`. As an object, a filter over
         * the actions registry (all `backend.actions.pluginSources`). Without a
         * filter the agent gets every registry action except destructive ones
         * and those of the `aws-genai` plugin.
         */
        tools?:
          | string[]
          | {
              /**
               * (Optional) Globs on action IDs, such as `catalog:*`. Only
               * matching actions are offered. An include that matches a
               * destructive action, or an `aws-genai` action, opts it in.
               */
              include?: string[];
              /**
               * (Optional) Globs on action IDs. Matching actions are removed.
               * Wins over `include`.
               */
              exclude?: string[];
              /**
               * (Optional) Only actions whose registry attributes equal every
               * attribute set here. Setting `destructive: true` opts into
               * destructive actions.
               */
              attributes?: {
                readOnly?: boolean;
                destructive?: boolean;
                idempotent?: boolean;
              };
              /**
               * (Optional) Which tool calls need the user's approval before
               * they run. Peer agents are never gated. Only the LangGraph
               * agent type supports it.
               */
              approval?: {
                /**
                 * (Optional) Globs on action IDs, such as `scaffolder:*`.
                 * Matching actions ask for approval before each run.
                 */
                required?: string[];
                /**
                 * (Optional) What to do with destructive actions: `require`
                 * (default) asks for approval, `skip` runs them without.
                 */
                destructive?: 'require' | 'skip';
                /**
                 * (Optional) Minutes an approval request stays valid, default
                 * 30. An unanswered request counts as rejected afterwards.
                 */
                timeoutMinutes?: number;
              };
            };
        /**
         * (Optional) Prompts offered before the conversation has begun, at most
         * 6 of at most 200 characters each.
         */
        suggestions?: string[];
        /**
         * (Optional) Follow-up prompts proposed after each answer. This costs
         * one short extra model call per answer, which is dropped when it takes
         * longer than 5 seconds. Only the LangGraph agent type supports it.
         */
        followUps?: {
          /**
           * (Optional) Whether follow-ups are proposed. Defaults to false.
           */
          enabled?: boolean;
          /**
           * (Optional) Model used for the call, of the same provider as the
           * agent. Defaults to the model of the agent.
           */
          model?: string;
        };
        /**
         * (Optional) Params that will be passed to the agent type for this agent
         */
        params?: any;
      };
    };
  };
}
