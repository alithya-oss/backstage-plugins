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

import {
  BeforeToolCallEvent,
  InterruptResponseContent,
  type Agent,
  type JSONValue,
} from '@strands-agents/sdk';
import { ActionsServiceAction } from '@backstage/backend-plugin-api/alpha';
import { StrandsApprovalConfig } from '../config';

function globToRegExp(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`);
}

/**
 * Whether a call of `action` needs the user's approval: it matches one of the
 * configured globs, or it is destructive and destructive actions are gated.
 *
 * @internal
 */
export function requiresApproval(
  action: Pick<ActionsServiceAction, 'id' | 'attributes'>,
  config: StrandsApprovalConfig,
): boolean {
  if (config.required.some(pattern => globToRegExp(pattern).test(action.id))) {
    return true;
  }
  return config.destructive === 'require' && action.attributes.destructive;
}

/** Name of the interrupt an approval pauses a run with. */
const APPROVAL_INTERRUPT = 'approval';

/**
 * What an approval interrupt carries. The snapshot stores it, so it holds the
 * action and its arguments and nothing from the run's configuration.
 *
 * @internal
 */
export interface ApprovalInterruptReason {
  kind: 'approval';
  toolCallId: string;
  /** ID of the registry action. */
  action: string;
  name: string;
  input: Record<string, unknown>;
  expiresAt: string;
}

/**
 * What the resuming run answers an approval interrupt with.
 *
 * @internal
 */
export interface ApprovalAnswer {
  decision: 'approve' | 'reject';
  reason?: string;
}

/**
 * The approval an interrupt asks for, or undefined when it is another kind of
 * interrupt.
 *
 * @internal
 */
export function approvalReasonOf(interrupt: {
  name: string;
  reason?: unknown;
}): ApprovalInterruptReason | undefined {
  const reason = interrupt.reason as Partial<ApprovalInterruptReason> | null;
  return interrupt.name === APPROVAL_INTERRUPT && reason?.kind === 'approval'
    ? (reason as ApprovalInterruptReason)
    : undefined;
}

/**
 * The result a denied call hands the model. It is a plain message, not an
 * error: the user chose it. The wording is the one of the LangGraph agent type.
 *
 * @internal
 */
export function deniedResult(reason?: string): string {
  switch (reason) {
    case 'expired':
      return 'The approval request expired before the user answered. The action was not run.';
    case 'superseded':
      return 'The user moved on before answering. The action was not run.';
    default:
      return reason
        ? `The user denied this action: ${reason}`
        : 'The user denied this action.';
  }
}

/**
 * Gates the tools that need approval, before any side effect.
 *
 * When a user can answer, the call pauses the run with an approval interrupt;
 * the resumed run runs this hook again and gets the answer back. Otherwise the
 * call is refused.
 *
 * @internal
 */
export function addApprovalHook(
  agent: Agent,
  options: {
    /** The actions that need approval, by tool name. */
    gated: Map<string, Pick<ActionsServiceAction, 'id'>>;
    interactive: boolean;
    timeoutMinutes: number;
  },
): void {
  const { gated, interactive, timeoutMinutes } = options;
  if (gated.size === 0) {
    return;
  }
  agent.addHook(BeforeToolCallEvent, event => {
    const action = gated.get(event.toolUse.name);
    if (!action) {
      return;
    }
    if (!interactive) {
      event.cancel = `Approval is required to run ${action.id} but no user is available to give it`;
      return;
    }
    const reason: ApprovalInterruptReason = {
      kind: 'approval',
      toolCallId: event.toolUse.toolUseId,
      action: action.id,
      name: event.toolUse.name,
      input: (event.toolUse.input ?? {}) as Record<string, unknown>,
      expiresAt: new Date(Date.now() + timeoutMinutes * 60_000).toISOString(),
    };
    const answer = event.interrupt<JSONValue>({
      name: APPROVAL_INTERRUPT,
      reason: reason as unknown as JSONValue,
    }) as unknown as ApprovalAnswer;
    if (answer?.decision !== 'approve') {
      event.cancel = deniedResult(answer?.reason);
    }
  });
}

/**
 * The interrupt answers of a resumed run. An approval given after it expired
 * counts as expired.
 *
 * @internal
 */
export function toInterruptResponses(
  decisions: ReadonlyArray<{
    approvalId: string;
    decision: 'approve' | 'reject';
    reason?: string;
  }>,
  pending: ReadonlyArray<{ approvalId: string; expiresAt?: string }>,
  now: Date = new Date(),
): InterruptResponseContent[] {
  const expiry = new Map(pending.map(p => [p.approvalId, p.expiresAt]));
  return decisions
    .filter(({ approvalId }) => expiry.has(approvalId))
    .map(({ approvalId, decision, reason }) => {
      const expiresAt = expiry.get(approvalId);
      const expired =
        decision === 'approve' && expiresAt && new Date(expiresAt) < now;
      const answer: ApprovalAnswer = expired
        ? { decision: 'reject', reason: 'expired' }
        : { decision, ...(reason && { reason }) };
      return new InterruptResponseContent({
        interruptId: approvalId,
        response: answer as unknown as JSONValue,
      });
    });
}
