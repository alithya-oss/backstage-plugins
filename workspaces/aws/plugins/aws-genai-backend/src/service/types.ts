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
  AgentModelStatus,
  AgentToolDescriptor,
  ChatApprovalDecision,
  ChatContext,
  ChatEvent,
  ChatSession,
  ConversationBranches,
  ConversationSummary,
  ConversationTurn,
  GenerateResponse,
  SearchIndexDescriptor,
  SyncResponse,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { BackstageCredentials } from '@backstage/backend-plugin-api';
import { Agent } from '../agent/Agent';

export interface AgentService {
  getAgents(): Agent[];

  getAgent(agentName: string): Agent | undefined;

  /**
   * The search indexes the named agent's tools may reach.
   */
  getSearchIndexes(
    agentName: string,
    credentials: BackstageCredentials,
  ): Promise<SearchIndexDescriptor[]>;

  stream(
    userMessage: string,
    options: {
      agentName: string;
      sessionId?: string;
      enabledSearchIndexes?: string[];
      credentials: BackstageCredentials;
      signal?: AbortSignal;
      enabledActions?: string[];
      context?: ChatContext;
      /**
       * Continues the run the conversation paused with a decision for each of
       * its pending approvals. Throws ConflictError when none is pending.
       */
      resume?: ChatApprovalDecision[];
      /** Whether the caller can show approval requests to a user. */
      canApprove?: boolean;
      /** Whether the caller shows follow-up suggestions after an answer. */
      suggestions?: boolean;
      /**
       * The stored turn the message follows; omitted means the head, `null`
       * the start of the conversation. A turn other than the head starts a
       * new branch. Throws InputError when it is not an assistant turn of the
       * session, ConflictError when the branch can no longer start there.
       */
      parentMessageId?: string | null;
      /** Answers the user turn `parentMessageId` again, as a new branch. */
      regenerate?: boolean;
      /** Ids for the turns the run stores. Throws InputError when taken. */
      messageIds?: { user?: string; assistant?: string };
    },
  ): Promise<ReadableStream<ChatEvent>>;

  listAgentTools(options: {
    agentName: string;
    credentials: BackstageCredentials;
  }): Promise<AgentToolDescriptor[]>;

  sync(
    userMessage: string,
    options: {
      agentName: string;
      sessionId?: string;
      credentials: BackstageCredentials;
      signal?: AbortSignal;
    },
  ): Promise<SyncResponse>;

  generate(
    prompt: string,
    options: {
      agentName: string;
      credentials?: BackstageCredentials;
      signal?: AbortSignal;
      responseFormat?: Record<string, any>;
    },
  ): Promise<GenerateResponse>;

  createSession(options: {
    agentName: string;
    credentials: BackstageCredentials;
  }): Promise<ChatSession>;

  endSession(options: {
    agentName: string;
    sessionId: string;
    credentials: BackstageCredentials;
  }): Promise<void>;

  getUserSession(options: {
    agentName: string;
    sessionId: string;
    credentials: BackstageCredentials;
  }): Promise<ChatSession | undefined>;

  getConversations(options: {
    agentName: string;
    credentials: BackstageCredentials;
    limit?: number;
  }): Promise<ConversationSummary[]>;

  getConversationTurns(options: {
    agentName: string;
    sessionId: string;
    credentials: BackstageCredentials;
  }): Promise<ConversationTurn[] | undefined>;
  /**
   * Every stored turn of a conversation, each with whether a branch can start
   * there, or undefined when the user owns no such conversation.
   */
  getConversationBranches(options: {
    agentName: string;
    sessionId: string;
    credentials: BackstageCredentials;
  }): Promise<ConversationBranches | undefined>;
  /**
   * Moves the conversation to the branch that ends at `messageId`. Throws
   * NotFoundError when the user owns no such conversation or turn.
   */
  setConversationHead(options: {
    agentName: string;
    sessionId: string;
    messageId: string;
    credentials: BackstageCredentials;
  }): Promise<void>;
  /** The model behind the agent, from configuration. Throws NotFoundError for an unknown agent. */
  getModelStatus(agentName: string): AgentModelStatus;
  /** Probes the model service, cached for a short time. Throws NotFoundError for an unknown agent. */
  checkModel(agentName: string): Promise<AgentModelStatus>;
  /** Throws NotFoundError when the user owns no such conversation. */
  renameConversation(options: {
    agentName: string;
    sessionId: string;
    title: string;
    credentials: BackstageCredentials;
  }): Promise<void>;
  /** Throws NotFoundError when the user owns no such conversation. */
  setConversationPinned(options: {
    agentName: string;
    sessionId: string;
    pinned: boolean;
    credentials: BackstageCredentials;
  }): Promise<void>;
  /** Throws NotFoundError when the user owns no such conversation. */
  deleteConversation(options: {
    agentName: string;
    sessionId: string;
    credentials: BackstageCredentials;
  }): Promise<void>;
}
