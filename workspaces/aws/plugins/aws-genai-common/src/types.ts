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

/**
 * Where the assistant was opened from. Holds references only, never entity
 * data: the backend resolves what it shows to the model.
 *
 * @public
 */
export type ChatContext =
  | { kind: 'entity'; entityRef: string }
  | { kind: 'search'; searchTerm?: string; filters?: Record<string, string[]> }
  | { kind: 'catalog'; filters?: Record<string, string[]> };

/**
 * An optional part of the event stream a client declares it understands.
 *
 * @public
 */
export type ChatFeature =
  | 'toolResults'
  | 'reasoning'
  | 'approvals'
  | 'sources'
  | 'suggestions'
  | 'done';

/**
 * A user's decision on one approval request.
 *
 * @public
 */
export interface ChatApprovalDecision {
  /** The `approvalId` of an `ApprovalRequestEvent`. */
  approvalId: string;
  decision: 'approve' | 'reject';
  /** Why the user decided so. At most 500 characters. */
  reason?: string;
}
/**
 * Answers the approvals a paused run waits for.
 *
 * @public
 */
export interface ChatResume {
  approvals: ChatApprovalDecision[];
}
/**
 * @public
 */
export interface ChatRequest {
  /**
   * The user's message. Empty on a resuming request, which sends `resume`
   * instead.
   */
  userMessage: string;
  sessionId: string | undefined;
  agentName: string;
  /**
   * The surface the run was started from. Holds references only. The backend
   * validates it, reads what it needs with the caller's credentials and shows
   * the result to the model for this run only.
   */
  context?: ChatContext;
  /**
   * Names of the agent's configured actions this run may use.
   *
   * Omitted means every action the agent's allowlist grants, which is the
   * behaviour of a client that predates this field. An empty array means the
   * run is offered no action at all.
   */
  enabledActions?: string[];
  /**
   * Types of the search indexes the run's tools may read.
   *
   * Omitted means no restriction is applied, which is the behaviour of a client
   * that predates this field. An empty array withholds every tool that reads a
   * search index.
   */
  enabledSearchIndexes?: string[];
  /**
   * Declares the caller understands `ToolResultEvent` and the invocation `id`
   * on `ToolEvent`.
   *
   * Left unset, the stream carries exactly the event shapes it carried before
   * those were added, because a client parses events with a strict
   * discriminated union that throws on an unknown type.
   */
  toolResults?: boolean;
  /**
   * Optional event types the caller understands. `toolResults: true` counts as
   * including `toolResults`. Names the server does not know are ignored, so a
   * newer client keeps working against an older server.
   */
  features?: ChatFeature[];
  /**
   * Continues a run that paused for approval. Sent without a user message, on
   * the session that paused.
   */
  resume?: ChatResume;
  /**
   * The stored message the new message follows. Omitted means the end of the
   * conversation's active branch, `null` means the start of the conversation.
   * Sending an earlier message than the end starts a new branch; the run forks
   * from the checkpoint recorded for it. Must belong to the session, else the
   * request is refused with a 400.
   */
  parentMessageId?: string | null;
  /**
   * Answers the user message `parentMessageId` again, as a new sibling of the
   * answer it already has. Sent with no `userMessage`.
   */
  regenerate?: boolean;
  /**
   * Identifiers the caller wants for the turns this run stores, so it can
   * refer to them before the run ends. The server makes them up when omitted.
   * They must be unique within the session.
   */
  messageIds?: { user?: string; assistant?: string };
}

/**
 * @public
 */
export interface GenerateRequest {
  prompt: string;
  agentName: string;
  responseFormat?: Record<string, any>;
}

/**
 * @public
 */
export interface AgentRequestOptions {
  token: string;
}

/**
 * @public
 */
export interface SyncResponse {
  sessionId: string;
  output: any;
}

/**
 * @public
 */
export interface GenerateResponse {
  output: any;
}

/**
 * @public
 */
export interface EndSessionRequest {
  sessionId: string;
  agentName: string;
}

/**
 * @public
 */
export interface ChatSession {
  sessionId: string;
  principal: string;
  agent: string;
  created: Date;
  lastActivity: Date;
  ended?: Date;
}

/**
 * One of the agent's tools, as advertised by the tool catalogue.
 *
 * @public
 */
export interface AgentToolDescriptor {
  /**
   * Name of the underlying action. Use `id` to identify the tool when it is
   * present, as names are only unique within a plugin.
   */
  name: string;
  /** ID of the action in the actions registry, such as `catalog:get-entity`. */
  id?: string;
  /** Plugin that registered the action. */
  pluginId?: string;
  title: string;
  description?: string;
  /**
   * What the tool is. Absent means an action, which is what a server that
   * predates this field advertises.
   */
  kind?: 'action' | 'agent';
  /** Registry attributes of the action. Absent for agents. */
  attributes?: {
    readOnly: boolean;
    destructive: boolean;
    idempotent: boolean;
  };
}

/**
 * One search index the agent's tools may reach, as advertised by the index
 * catalogue.
 *
 * @public
 */
export interface SearchIndexDescriptor {
  /** Search index type, as a Backstage search collator declares it. */
  type: string;
  title: string;
  /** Whether any tool the agent's allowlist grants reads this index. */
  covered: boolean;
}

/**
 * A tool invocation recorded against a stored turn.
 *
 * @public
 */
export interface ToolInvocation {
  id: string;
  name: string;
  input: string;
  /** Absent while the outcome is unknown, or for a run that was interrupted. */
  output?: string;
  isError?: boolean;
  /** Set on a call that needs, or got, a user's decision before it ran. */
  approval?: ToolApproval;
}

/**
 * The approval state of a tool invocation.
 *
 * `lost` means the paused run can no longer be resumed, for example because its
 * checkpoint was dropped by a restart.
 *
 * @public
 */
export interface ToolApproval {
  id: string;
  state:
    | 'pending'
    | 'approved'
    | 'rejected'
    | 'expired'
    | 'superseded'
    | 'lost';
  /** ISO 8601 timestamp of the request. */
  requestedAt: string;
  /** ISO 8601 timestamp after which a pending request counts as rejected. */
  expiresAt?: string;
  reason?: string;
}

/**
 * A source an answer cites, such as a TechDocs page or a catalog entity.
 *
 * @public
 */
export interface ConversationSource {
  /** Identifies the source within the answer. Equal ids are one source. */
  id: string;
  /** What the source is, such as `techdocs` or `catalog`. */
  kind: string;
  title: string;
  /** An `http(s)` URL, or a path relative to the Backstage app. */
  url?: string;
  entityRef?: string;
  snippet?: string;
  /** Identifier of the tool invocation the source was found by. */
  toolCallId?: string;
}
/**
 * One ordered part of a stored assistant turn. Parts keep the order in which
 * the run produced reasoning, text, tool calls and sources.
 *
 * @public
 */
export type ConversationPart =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | ({ type: 'tool-call' } & ToolInvocation)
  | ({ type: 'source' } & ConversationSource);

/**
 * @public
 */
export type ConversationRole = 'user' | 'assistant';

/**
 * One stored turn of a conversation.
 *
 * @public
 */
export interface ConversationTurn {
  role: ConversationRole;
  content: string;
  toolInvocations?: ToolInvocation[];
  /**
   * The turn as ordered parts. Absent on turns stored before parts existed:
   * read those as their tool invocations followed by `content`.
   */
  parts?: ConversationPart[];
  /**
   * Set on an assistant turn whose run failed after producing some text, so a
   * reader can tell a truncated answer from a complete one.
   */
  interrupted?: boolean;
  /** Identifies the turn within its conversation. */
  id?: string;
  /** The turn this one follows; `null` for the first turn of a conversation. */
  parentId?: string | null;
  /**
   * Whether a new branch can start at this turn, that is whether the agent can
   * still resume from the checkpoint recorded for it. Only set when every
   * branch is listed.
   */
  canBranch?: boolean;
  /** The agent checkpoint a branch starts from. Only set when every branch is listed. */
  checkpointId?: string;
}

/**
 * Every stored turn of a conversation, across its branches.
 *
 * @public
 */
export interface ConversationBranches {
  sessionId: string;
  /** The last turn of the branch the conversation is on, if it has a turn. */
  headId?: string | null;
  /** Every turn, parents before children. */
  turns: ConversationTurn[];
}

/**
 * One of the signed-in user's conversations, as advertised by the conversation
 * list.
 *
 * @public
 */
export interface ConversationSummary {
  sessionId: string;
  /** Derived from the first prompt of the session, once it has one. */
  title?: string;
  /** ISO 8601 timestamp of the conversation's most recent activity. */
  lastActivity: string;
  /** ISO 8601 timestamp, set once the conversation was ended. */
  ended?: string;
  /** Whether the user pinned the conversation to the top of the list. */
  pinned?: boolean;
}
/**
 * Which model backs an agent, and what is known about its availability.
 *
 * Never carries credentials: no API key, AWS profile or URL user information.
 *
 * @public
 */
export interface AgentModelStatus {
  /** Model provider, for example `bedrock`, `openai` or `ollama`. */
  provider: string;
  modelId?: string;
  region?: string;
  /** Endpoint of the model service, without user information or query. */
  baseUrl?: string;
  /**
   * `configured` is what the configuration says, `connected` and
   * `unreachable` are the outcome of a connection check, `unknown` means the
   * agent type does not describe its model.
   */
  status: 'configured' | 'connected' | 'unreachable' | 'unknown';
  /** ISO 8601 timestamp of the connection check that produced the status. */
  checkedAt?: string;
  message?: string;
}
