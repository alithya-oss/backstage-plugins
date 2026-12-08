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
  ConversationSource,
  ToolApproval,
} from '@alithya-oss/backstage-plugins-aws-genai-common';

/**
 * One tool invocation belonging to an assistant turn. `output` and `isError`
 * stay absent until the matching `ToolResultEvent` arrives; that absence is
 * what the tool rendering reads as "still running".
 */
export interface AssistantToolInvocation {
  id: string;
  /** Set on a call that needs, or got, the user's decision before it ran. */
  approval?: ToolApproval;
  name: string;
  /** The arguments exactly as the backend reported them (a JSON string). */
  input: string;
  output?: string;
  isError?: boolean;
}

/**
 * Lifecycle of an assistant turn. `error` and `cancelled` keep whatever text
 * had arrived: the turn is marked interrupted, never presented as complete.
 */
export type AssistantTurnStatus =
  | { type: 'running' }
  | { type: 'complete' }
  /** The run stopped to wait for the user to approve or deny tool calls. */
  | { type: 'paused' }
  | { type: 'cancelled' }
  | { type: 'error'; message: string };

/**
 * One ordered part of an assistant turn. A `tool-call` part refers to the
 * invocation with the same id in {@link AssistantTurn.invocations}. A `source`
 * part is a source the answer cites.
 */
export type AssistantPart =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'tool-call'; id: string }
  | ({ type: 'source' } & ConversationSource);

/** One turn of the conversation as the page holds it. */
export interface AssistantTurn {
  id: string;
  role: 'user' | 'assistant';
  /** The concatenation of the fragments received so far. */
  text: string;
  invocations?: AssistantToolInvocation[];
  /**
   * The order reasoning, text, tool calls and sources arrived in. Absent on a turn
   * that has none, which renders as its invocations followed by its text.
   */
  parts?: AssistantPart[];
  /** Absent on a user turn. */
  status?: AssistantTurnStatus;
  /**
   * The turn this one follows, `null` for a first turn. Absent means the turn
   * before it in the list.
   */
  parentId?: string | null;
  /**
   * Whether the user can edit this turn, or regenerate this answer, as a new
   * branch. Absent means yes.
   */
  canBranch?: boolean;
  /** Set on a turn the backend did not store, which no branch can start from. */
  local?: boolean;
}

/**
 * Why a run failed. `agent` is a failure the agent reported through the
 * stream; `transport` is a failure to reach the chat service. The page words
 * the two differently.
 */
export interface AssistantThreadError {
  kind: 'agent' | 'transport';
  message: string;
}
