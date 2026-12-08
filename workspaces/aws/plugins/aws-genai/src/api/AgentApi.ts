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

import { createApiRef } from '@backstage/core-plugin-api';
import {
  AgentModelStatus,
  AgentToolDescriptor,
  ChatEvent,
  ChatRequest,
  ChatSession,
  ConversationBranches,
  ConversationSummary,
  ConversationTurn,
  EndSessionRequest,
  SearchIndexDescriptor,
} from '@alithya-oss/backstage-plugins-aws-genai-common';

export const agentApiRef = createApiRef<AgentApi>({
  id: 'plugin.aws-genai-agent.service',
});

export interface AgentApi {
  chatSync(
    request: ChatRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<ChatEvent>;

  endSession(request: EndSessionRequest): Promise<void>;

  getUserSession(
    agent: string,
    sessionId: string,
  ): Promise<ChatSession | undefined>;

  /**
   * Opens a chat run like {@link AgentApi.chatSync}, but reports a failure to
   * reach the chat service by throwing a {@link ChatServiceUnavailableError}
   * instead of folding it into an `ErrorEvent`. An `ErrorEvent` therefore
   * always means the agent reported the failure.
   */
  chatStream(
    request: ChatRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<ChatEvent>;

  /** The tools the agent may use, as reported by the backend. */
  getAgentTools(agent: string): Promise<AgentToolDescriptor[]>;

  /** The prompts the agent offers before a conversation has begun. */
  getAgentSuggestions(agent: string): Promise<string[]>;
  /** The search indexes a run of the agent may reach. */
  getSearchIndexes(agent: string): Promise<SearchIndexDescriptor[]>;

  /** The signed-in user's conversations with the agent, newest first. */
  getConversations(
    agent: string,
    options?: { limit?: number },
  ): Promise<ConversationSummary[]>;

  /** The stored turns of a conversation, or `undefined` when it is unknown. */
  getConversationTurns(
    agent: string,
    sessionId: string,
  ): Promise<ConversationTurn[] | undefined>;
  /**
   * Every stored turn of a conversation across its branches, with the head
   * and whether a branch can start at each turn, or `undefined` when it is
   * unknown.
   */
  getConversationBranches?(
    agent: string,
    sessionId: string,
  ): Promise<ConversationBranches | undefined>;
  /** Keeps the conversation on the branch that ends at `messageId`. */
  setConversationHead?(
    agent: string,
    sessionId: string,
    messageId: string,
  ): Promise<void>;
  /** The model the agent uses, as configured. Makes no call to the model. */
  getModelStatus(agent: string): Promise<AgentModelStatus>;
  /** Asks the backend to probe the model service and reports the outcome. */
  checkModel(agent: string): Promise<AgentModelStatus>;
  /** Renames one of the signed-in user's conversations. */
  renameConversation(
    agent: string,
    sessionId: string,
    title: string,
  ): Promise<void>;
  /** Pins or unpins one of the signed-in user's conversations. */
  setConversationPinned(
    agent: string,
    sessionId: string,
    pinned: boolean,
  ): Promise<void>;
  /** Deletes a conversation and its messages for good. */
  deleteConversation(agent: string, sessionId: string): Promise<void>;
}

/**
 * The chat service could not be reached, or refused the request before any
 * event was streamed.
 */
export class ChatServiceUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = 'ChatServiceUnavailableError';
    if (options?.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}
