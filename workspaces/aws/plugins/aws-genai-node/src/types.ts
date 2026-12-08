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
  BackstageCredentials,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { CompoundEntityRef } from '@backstage/catalog-model';
import { ToolInterface } from '@langchain/core/tools';
import {
  AgentModelStatus,
  ChatEvent,
  GenerateResponse,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { Config } from '@backstage/config';
import { ActionsServiceAction } from '@backstage/backend-plugin-api/alpha';
import { PeerAgentToolInstance } from './peerAgent';

/**
 * A decision on one approval request, handed to a resuming run.
 *
 * @public
 */
export interface AgentApprovalDecision {
  approvalId: string;
  decision: 'approve' | 'reject';
  reason?: string;
}
/**
 * A tool call a paused run waits to have approved.
 *
 * @public
 */
export interface AgentPendingApproval {
  approvalId: string;
  /** Identifier of the tool call the run is paused on. */
  toolCallId: string;
  name: string;
  /** ID of the registry action behind the tool. */
  action?: string;
  /** The arguments the tool runs with if approved, as JSON text. */
  input: string;
  /** ISO 8601 timestamp after which the request counts as rejected. */
  expiresAt?: string;
}
/**
 * @public
 */
export interface AgentType {
  stream(
    userMessage: string,
    sessionId: string,
    newSession: boolean,
    agentActions: ActionsServiceAction[],
    peerAgentTools: PeerAgentToolInstance[],
    logger: LoggerService,
    options: {
      userEntityRef?: CompoundEntityRef;
      credentials: BackstageCredentials;
      signal?: AbortSignal;
      /**
       * Text shown to the model for this run only. It is never stored in the
       * conversation or the checkpoint.
       */
      runContext?: string;
      /**
       * Continues a run that paused for approval, with a decision for each of
       * its pending approvals. `userMessage` is ignored.
       */
      resume?: AgentApprovalDecision[];
      /**
       * Whether a user can answer an approval request in this run. When not
       * `true`, a tool that needs approval is refused instead of pausing the
       * run.
       */
      approval?: { interactive: boolean };
      /**
       * Starts the run from this checkpoint of the conversation instead of
       * from its latest one, which forks the conversation. Ignored by an agent
       * type without `getCheckpointId`.
       */
      checkpointId?: string;
    },
  ): Promise<ReadableStream<ChatEvent>>;

  generate(
    prompt: string,
    sessionId: string,
    agentActions: ActionsServiceAction[],
    peerAgentTools: PeerAgentToolInstance[],
    logger: LoggerService,
    options: {
      responseFormat?: Record<string, any>;
      userEntityRef?: CompoundEntityRef;
      credentials: BackstageCredentials;
    },
  ): Promise<GenerateResponse>;

  /**
   * The approvals a paused conversation waits for, read from its checkpoint.
   * Omit it when the agent type never pauses for approval.
   */
  getPendingApprovals?(
    sessionId: string,
    agentActions: ActionsServiceAction[],
    peerAgentTools: PeerAgentToolInstance[],
    options: { credentials: BackstageCredentials },
  ): Promise<AgentPendingApproval[]>;
  /**
   * The id of a checkpoint of the conversation: the `latest` one, which is
   * where the last run ended, or the `first` one, which is before any message.
   * Undefined when the conversation has none. Omit it, with `hasCheckpoint`,
   * when the agent type cannot start a run from an earlier point.
   */
  getCheckpointId?(
    sessionId: string,
    position: 'latest' | 'first',
  ): Promise<string | undefined>;
  /** Whether a run can still start from the checkpoint. */
  hasCheckpoint?(sessionId: string, checkpointId: string): Promise<boolean>;
  /**
   * Proposes up to `count` prompts the user could send after an answer. Called
   * with a short deadline after the answer ended. Omit it when the agent type
   * cannot make the extra model call.
   */
  suggestFollowUps?(
    input: { userMessage: string; reply: string },
    options: { model?: string; count: number; signal: AbortSignal },
  ): Promise<string[]>;
  /**
   * Describes the model behind the agent, from configuration alone and without
   * credentials. Omit it when the agent type has no single model to describe.
   */
  describeModel?(): AgentModelStatus;

  /**
   * Probes whether the model service answers. Never called on its own, only
   * when a user asks for a connection check.
   */
  checkModel?(signal: AbortSignal): Promise<AgentModelStatus>;
}

/**
 * @public
 */
export interface AgentTypeFactory {
  create(agentConfig: AgentConfig, tools: ToolInterface[]): Promise<AgentType>;

  getTypeName(): string;
}

/**
 * @public
 */
export interface GenAIConfig {
  registerCoreActions: boolean;
}

/**
 * Selects, from the actions registry, the actions an agent may use. Patterns
 * are globs on the action ID, for example `catalog:*`.
 *
 * @public
 */
export interface AgentActionFilter {
  /** Only actions matching one of these patterns. Absent means every action. */
  include?: string[];
  /** Actions matching one of these patterns are removed. Wins over `include`. */
  exclude?: string[];
  /** Only actions whose attributes equal every attribute set here. */
  attributes?: {
    readOnly?: boolean;
    destructive?: boolean;
    idempotent?: boolean;
  };
}

/**
 * @public
 */
export interface AgentConfig {
  name: string;
  description: string;
  prompt: string;
  type?: string;
  /** Built-in toolkit tools, such as `agent:<name>`. */
  tools: string[];
  /**
   * Filter over the actions registry, from `tools` given as an object.
   */
  actionFilter?: AgentActionFilter;
  /**
   * Bare action names from the legacy `actions` list.
   *
   * @deprecated Use `actionFilter`, configured as `tools.include`.
   */
  actions: string[];
  peerAgents: string[];
  config: Config;
}

/**
 * @public
 */
export interface PeerAgentRunner {
  invoke(
    name: string,
    query: string,
    credentials: BackstageCredentials,
    signal?: AbortSignal,
  ): Promise<PeerAgentResponse>;
}

/**
 * @public
 */
export interface PeerAgentResponse {
  output: string;
}
