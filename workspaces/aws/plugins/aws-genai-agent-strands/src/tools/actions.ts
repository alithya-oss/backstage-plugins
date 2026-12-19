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

import { FunctionTool, type Tool } from '@strands-agents/sdk';
import {
  ActionsService,
  ActionsServiceAction,
} from '@backstage/backend-plugin-api/alpha';
import { BackstageCredentials } from '@backstage/backend-plugin-api';
import { JsonObject } from '@backstage/types';
import { requiresApproval } from '../approval';
import { StrandsApprovalConfig } from '../config';

/**
 * Bridges registry actions to Strands tools.
 *
 * The tools close over this call's `credentials`, so every action runs as the
 * caller and two concurrent callers never share credentials.
 *
 * An action that needs approval is refused until the approval hook is added:
 * it never runs unattended.
 *
 * @internal
 */
export function createActionTools(options: {
  actions: ActionsService;
  agentActions: ActionsServiceAction[];
  credentials: BackstageCredentials;
  approval: StrandsApprovalConfig;
}): Tool[] {
  const { actions, agentActions, credentials, approval } = options;
  return agentActions.map(
    action =>
      new FunctionTool({
        name: action.name,
        description: action.description,
        inputSchema: action.schema.input as any,
        callback: async input => {
          if (requiresApproval(action, approval)) {
            throw new Error(
              `Approval is required to run ${action.id} and is not available for this agent`,
            );
          }
          const result = await actions.invoke({
            id: action.id,
            input: input as JsonObject,
            credentials,
          });
          return result as any;
        },
      }),
  );
}
