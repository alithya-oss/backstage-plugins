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
  ConversationPart,
  ConversationTurn,
  ToolApproval,
  ToolInvocation,
} from '@alithya-oss/backstage-plugins-aws-genai-common';

export type ApprovalState = ToolApproval['state'];

/**
 * Copies a stored assistant turn with the approval of each listed tool call
 * moved to a new state.
 */
export function withApprovalStates(
  turn: ConversationTurn,
  states: Map<string, { state: ApprovalState; reason?: string }>,
): ConversationTurn {
  const settle = <T extends { approval?: ToolApproval }>(invocation: T): T => {
    const change = invocation.approval && states.get(invocation.approval.id);
    return change
      ? {
          ...invocation,
          approval: {
            ...invocation.approval!,
            state: change.state,
            ...(change.reason && { reason: change.reason }),
          },
        }
      : invocation;
  };
  return {
    ...turn,
    toolInvocations: turn.toolInvocations?.map(
      (invocation): ToolInvocation => settle(invocation),
    ),
    parts: turn.parts?.map(
      (part): ConversationPart =>
        part.type === 'tool-call' ? settle(part) : part,
    ),
  };
}

/**
 * Whether a stored assistant turn holds a tool call that waits, or waited, for
 * an approval without a result: the model service refuses a run that
 * continues from such a turn.
 */
export function hasUnansweredCall(turn: ConversationTurn): boolean {
  return (turn.parts ?? []).some(
    part =>
      part.type === 'tool-call' &&
      part.approval !== undefined &&
      part.output === undefined,
  );
}
/** Ids of the approvals a stored turn still waits for. */
export function pendingApprovalIds(turn: ConversationTurn): string[] {
  return (turn.parts ?? []).flatMap(part =>
    part.type === 'tool-call' && part.approval?.state === 'pending'
      ? [part.approval.id]
      : [],
  );
}
