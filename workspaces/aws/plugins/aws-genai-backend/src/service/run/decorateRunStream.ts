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
  LoggerService,
} from '@backstage/backend-plugin-api';
import type { GenaiSourceExtractor } from '@alithya-oss/backstage-plugins-aws-genai-node';
import type { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import type { Agent } from '../../agent/Agent';
import type { ApprovalAudit } from '../approvalAudit';
import { limitToolOutputs } from '../limits';
import { extractSources } from '../sources';
import type { AuditContext, RunPlan } from './RunPlanner';

/**
 * Maps tool names to registry action ids, once per run and only when a source
 * extractor asks. A name two actions share maps to none.
 */
function actionIdResolver(agent: Agent, credentials: BackstageCredentials) {
  let actionIds: Promise<Map<string, string>> | undefined;
  return async (name: string) => {
    actionIds ??= agent.listTools(credentials).then(tools => {
      const ids = new Map<string, string>();
      const ambiguous = new Set<string>();
      for (const tool of tools) {
        if (tool.kind === 'action' && tool.id) {
          if (ids.has(tool.name)) {
            ambiguous.add(tool.name);
          }
          ids.set(tool.name, tool.id);
        }
      }
      ambiguous.forEach(duplicate => ids.delete(duplicate));
      return ids;
    });
    return (await actionIds).get(name);
  };
}

/**
 * Adds what the client sees besides the agent's own events, in this order:
 * sources, read from the full tool outputs; then the outputs cut to the
 * configured size; then the audit of the approved calls.
 */
export function decorateRunStream(options: {
  source: ReadableStream<ChatEvent>;
  agent: Agent;
  credentials: BackstageCredentials;
  plan: RunPlan;
  extractors: GenaiSourceExtractor[];
  logger: LoggerService;
  maxToolOutputBytes: number;
  audit: ApprovalAudit;
  auditContext: AuditContext;
}): ReadableStream<ChatEvent> {
  const { plan } = options;
  const withSources = extractSources(options.source, {
    extractors: options.extractors,
    logger: options.logger,
    resolveActionId: actionIdResolver(options.agent, options.credentials),
    known: plan.continueFrom?.turn.toolInvocations?.map(
      ({ id, name, input }) => ({ id, name, input }),
    ),
  });
  return options.audit.watch(
    limitToolOutputs(withSources, options.maxToolOutputBytes),
    options.auditContext,
    plan.approved,
  );
}
