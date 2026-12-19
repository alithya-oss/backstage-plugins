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
  techdocs?: {
    /**
     * (Optional) Settings of the LikeC4 viewer module, which publishes the
     * full LikeC4 viewer (`likec4 build`) in each docs site that has a LikeC4
     * project.
     */
    likec4Viewer?: {
      /**
       * (Optional) Command that runs the LikeC4 CLI, as the executable and its
       * first arguments. It runs without a shell. Defaults to `['likec4']`.
       * Example: `['npx', '-y', 'likec4@1.61.1']`.
       */
      command?: string[];
      /**
       * (Optional) Name of the folder, inside the project folder of the built
       * site, that receives the viewer. Defaults to `viewer`.
       */
      outputDirName?: string;
      /**
       * (Optional) Time limit of one `likec4 build`, in milliseconds. Defaults
       * to 300000 (5 minutes).
       */
      timeoutMs?: number;
    };
  };
}
