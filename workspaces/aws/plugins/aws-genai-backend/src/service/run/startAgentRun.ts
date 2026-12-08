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
import type {
  BackstageCredentials,
  BackstageServicePrincipal,
  BackstageUserPrincipal,
} from '@backstage/backend-plugin-api';
import type { CompoundEntityRef } from '@backstage/catalog-model';
import type { PeerAgentTool } from '@alithya-oss/backstage-plugins-aws-genai-node';
import type {
  ChatContext,
  ChatEvent,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import type { Agent } from '../../agent/Agent';
import type { SearchIndexConfig } from '../../config/config';
import type { RunPlan } from './RunPlanner';

/** Starts the agent on a planned run and returns its event stream. */
export async function startAgentRun(options: {
  agent: Agent;
  sessionId: string;
  newSession: boolean;
  plan: RunPlan;
  /** The run continues after approval answers instead of taking a message. */
  resuming: boolean;
  peerTools: PeerAgentTool[];
  userEntityRef?: CompoundEntityRef;
  credentials: BackstageCredentials<
    BackstageUserPrincipal | BackstageServicePrincipal
  >;
  signal?: AbortSignal;
  context?: ChatContext;
  resolveContext?: (
    context: ChatContext,
    credentials: BackstageCredentials,
  ) => Promise<string | undefined>;
  enabledActions?: string[];
  searchScope?: { indexes: SearchIndexConfig[]; enabledIndexes: string[] };
}): Promise<ReadableStream<ChatEvent>> {
  const { agent, plan, resuming, credentials, context, resolveContext } =
    options;
  const { branch, interactive, decisions } = plan;
  // Shown to the model for this run only. Turns and titles keep the raw
  // user message.
  const runContext =
    !resuming && context && resolveContext
      ? await resolveContext(context, credentials)
      : undefined;
  return agent.stream(
    resuming ? '' : plan.prompt,
    options.sessionId,
    options.newSession || branch?.restart === true,
    options.peerTools,
    {
      userEntityRef: options.userEntityRef,
      credentials,
      signal: options.signal,
      ...(branch?.forkFrom && { checkpointId: branch.forkFrom }),
      ...(interactive && { approval: { interactive } }),
      ...(decisions && { resume: decisions }),
      ...(runContext !== undefined && { runContext }),
      ...(options.enabledActions !== undefined && {
        enabledActions: options.enabledActions,
      }),
      ...(options.searchScope && { searchScope: options.searchScope }),
    },
  );
}
