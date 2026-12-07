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
    chat?: {
      /**
       * (Optional) Whether to show the information button in the chat interface
       * If not set, information model cannot be accessed
       * @visibility frontend
       */
      showInformation?: boolean;
    };
    /**
     * (Optional) The chat modal that opens from the search page, the catalog
     * and catalog entity pages.
     */
    chatModal?: {
      /**
       * Whether the chat modal and its trigger are mounted. Defaults to true.
       * @visibility frontend
       */
      enabled?: boolean;
      /**
       * The agent the modal talks to. Defaults to `general`.
       * @visibility frontend
       */
      agent?: string;
      /**
       * Agent overrides per page the modal is opened from.
       * @visibility frontend
       */
      surfaces?: {
        search?: {
          /** @visibility frontend */
          agent?: string;
        };
        catalog?: {
          /** @visibility frontend */
          agent?: string;
        };
        entity?: {
          /** @visibility frontend */
          agent?: string;
        };
      };
      /**
       * Route patterns the trigger is shown on. A pattern naming an entity
       * (`:name`) is an entity page, a pattern under `/search` is the search
       * page and any other is the catalog. Defaults to `/search`, `/catalog`
       * and `/catalog/:namespace/:kind/:name`.
       * @visibility frontend
       */
      routes?: string[];
    };
  };
}
