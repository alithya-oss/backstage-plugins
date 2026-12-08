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
import { ActionsServiceAction } from '@backstage/backend-plugin-api/alpha';
import { LangGraphAgentApprovalConfig } from '../config';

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
 */
export function requiresApproval(
  action: Pick<ActionsServiceAction, 'id' | 'attributes'>,
  config: LangGraphAgentApprovalConfig,
): boolean {
  if (config.required.some(pattern => globToRegExp(pattern).test(action.id))) {
    return true;
  }
  return config.destructive === 'require' && action.attributes.destructive;
}
/**
 * What an approval interrupt carries. The checkpoint stores it, so it holds
 * the action and its arguments and nothing from the run's configuration.
 */
export interface ApprovalInterruptValue {
  kind: 'approval';
  toolCallId: string;
  /** ID of the registry action. */
  action: string;
  name: string;
  input: Record<string, unknown>;
  expiresAt: string;
}
export function isApprovalInterruptValue(
  value: unknown,
): value is ApprovalInterruptValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { kind?: unknown }).kind === 'approval'
  );
}
/** What the resuming run answers an approval interrupt with. */
export interface ApprovalAnswer {
  decision: 'approve' | 'reject';
  reason?: string;
}
/**
 * The result a rejected call hands the model. It is a plain result, not an
 * error: the user chose it.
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
