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
  AgentSuggestionsConfig,
  readAgentSuggestions,
  SearchIndexConfig,
} from '../config/config';
import { applySearchIndexScope } from '../search';
import { Toolkit } from '../tools/Toolkit';
import { selectActions } from '../tools/actionFilter';
import {
  BackstageCredentials,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { ToolInterface } from '@langchain/core/tools';
import { CompoundEntityRef } from '@backstage/catalog-model';
import {
  AgentApprovalDecision,
  AgentConfig,
  AgentPendingApproval,
  AgentType,
  AgentTypeFactory,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import {
  AgentModelStatus,
  AgentToolDescriptor,
  ChatEvent,
  GenerateResponse,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { ActionsService } from '@backstage/backend-plugin-api/alpha';
import {
  PeerAgentTool,
  PeerAgentToolInstance,
} from '@alithya-oss/backstage-plugins-aws-genai-node';

/**
 * The search indexes a run may read: the configured indexes, and the types
 * among them the run enabled.
 */
export interface SearchScope {
  indexes: SearchIndexConfig[];
  enabledIndexes: string[] | undefined;
}

export class Agent {
  private readonly warned = new Set<string>();
  private suggestionsConfig?: AgentSuggestionsConfig;

  constructor(
    private readonly agentConfig: AgentConfig,
    private readonly agentType: AgentType,
    private readonly logger: LoggerService,
    private readonly actions: ActionsService,
  ) {}

  static async fromConfig(
    agentConfig: AgentConfig,
    agentTypeFactory: AgentTypeFactory,
    toolkit: Toolkit,
    actions: ActionsService,
    logger: LoggerService,
  ): Promise<Agent> {
    const tools: ToolInterface[] = [];

    logger.info(`Creating agent '${agentConfig.name}'`);

    for (let toolName of agentConfig.tools) {
      if (toolName.startsWith('agent:')) {
        const agentName = toolName.split(':')[1];

        toolName = `agent-${agentName}`;
      }

      const tool = toolkit.getToolByName(toolName);

      if (!tool) {
        throw new Error(`Unknown tool ${toolName}`);
      }

      tools.push(tool);
    }

    const agentType = await agentTypeFactory.create(agentConfig, tools);

    const agent = new Agent(agentConfig, agentType, logger, actions);
    // A misconfigured agent fails at startup, not at its first request.
    agent.getSuggestions();
    return agent;
  }

  public getName() {
    return this.agentConfig.name;
  }

  /**
   * IDs and names of the registry actions the agent's configuration grants.
   */
  public async getGrantedActionNames(
    credentials: BackstageCredentials,
  ): Promise<string[]> {
    const granted = await this.getGrantedActions(credentials);
    return granted.flatMap(action => [action.id, action.name]);
  }

  /** The prompts offered before a conversation has begun. */
  public getSuggestions(): string[] {
    this.suggestionsConfig ??= readAgentSuggestions(this.agentConfig.config);
    return [...this.suggestionsConfig.suggestions];
  }

  /**
   * Whether follow-ups after an answer are enabled and the agent type can
   * propose them.
   */
  public hasFollowUps(): boolean {
    this.getSuggestions();
    return (
      this.suggestionsConfig!.followUps.enabled &&
      this.agentType.suggestFollowUps !== undefined
    );
  }

  /** Proposes follow-up prompts for an answer, or none when disabled. */
  public async suggestFollowUps(
    input: { userMessage: string; reply: string },
    options: { count: number; signal: AbortSignal },
  ): Promise<string[]> {
    if (!this.hasFollowUps()) {
      return [];
    }
    return this.agentType.suggestFollowUps!(input, {
      ...options,
      model: this.suggestionsConfig!.followUps.model,
    });
  }

  public getDescription() {
    return this.agentConfig.description;
  }

  public async stream(
    userMessage: string,
    sessionId: string,
    newSession: boolean,
    peerAgentTools: PeerAgentTool[],
    options: {
      userEntityRef?: CompoundEntityRef;
      credentials: BackstageCredentials;
      signal?: AbortSignal;
      searchScope?: SearchScope;
      /**
       * IDs of the granted actions this run may use. Absent means every
       * granted action, empty means none. A bare action name also matches.
       */
      enabledActions?: string[];
      /** Shown to the model for this run only, never stored. */
      runContext?: string;
      /** Decisions that continue a run paused for approval. */
      resume?: AgentApprovalDecision[];
      /** Whether a user can answer an approval request in this run. */
      approval?: { interactive: boolean };
      /** Starts the run from this checkpoint, which forks the conversation. */
      checkpointId?: string;
    },
  ): Promise<ReadableStream<ChatEvent>> {
    // The selections are applied here, so the agent type never sees the fields.
    const { enabledActions, searchScope, ...agentOptions } = options;
    const { credentials, signal } = agentOptions;

    const actions = await this.getRunActions(credentials, {
      enabledActions,
      searchScope,
    });
    return this.agentType.stream(
      userMessage,
      sessionId,
      newSession,
      actions,
      this.getPeerAgentTools(peerAgentTools, credentials, signal),
      this.logger,
      agentOptions,
    );
  }

  /** Whether the agent type can start a run from an earlier checkpoint. */
  public canBranch(): boolean {
    return (
      this.agentType.getCheckpointId !== undefined &&
      this.agentType.hasCheckpoint !== undefined
    );
  }
  /**
   * The latest checkpoint of a conversation, or its first one, before any
   * message. Undefined when there is none or the agent type cannot branch.
   */
  public async getCheckpointId(
    sessionId: string,
    position: 'latest' | 'first',
  ): Promise<string | undefined> {
    return this.canBranch()
      ? this.agentType.getCheckpointId!(sessionId, position)
      : undefined;
  }
  /** Whether a run can still start from the checkpoint. */
  public async hasCheckpoint(
    sessionId: string,
    checkpointId: string,
  ): Promise<boolean> {
    return this.canBranch()
      ? this.agentType.hasCheckpoint!(sessionId, checkpointId)
      : false;
  }
  /**
   * The approvals a conversation is paused on, each with whether its action is
   * still available to a run with these selections. Empty when the agent type
   * never pauses.
   */
  public async getPendingApprovals(
    sessionId: string,
    peerAgentTools: PeerAgentTool[],
    options: {
      credentials: BackstageCredentials;
      enabledActions?: string[];
      searchScope?: SearchScope;
    },
  ): Promise<(AgentPendingApproval & { available: boolean })[]> {
    if (!this.agentType.getPendingApprovals) {
      return [];
    }
    const { credentials } = options;
    // The conversation's own tool set is rebuilt from the whole grant, so a
    // call can be rejected even when this run no longer offers its action.
    const granted = await this.getGrantedActions(credentials);
    const offered = await this.getRunActions(credentials, options);
    const pending = await this.agentType.getPendingApprovals(
      sessionId,
      granted,
      this.getPeerAgentTools(peerAgentTools, credentials),
      { credentials },
    );
    return pending.map(approval => ({
      ...approval,
      available: offered.some(action => action.id === approval.action),
    }));
  }
  private async getRunActions(
    credentials: BackstageCredentials,
    selection: { enabledActions?: string[]; searchScope?: SearchScope },
  ) {
    const { enabledActions, searchScope } = selection;
    const granted = await this.getGrantedActions(credentials);
    const selected = enabledActions
      ? granted.filter(
          action =>
            enabledActions.includes(action.id) ||
            enabledActions.includes(action.name),
        )
      : granted;
    return applySearchIndexScope(
      selected,
      searchScope?.indexes ?? [],
      searchScope?.enabledIndexes,
    );
  }
  public async generate(
    prompt: string,
    sessionId: string,
    peerAgentTools: PeerAgentTool[],
    options: {
      responseFormat?: Record<string, any>;
      userEntityRef?: CompoundEntityRef;
      responseSchema?: any;
      credentials: BackstageCredentials;
      signal?: AbortSignal;
    },
  ): Promise<GenerateResponse> {
    const { credentials, signal } = options;

    return this.agentType.generate(
      prompt,
      sessionId,
      await this.getGrantedActions(credentials),
      this.getPeerAgentTools(peerAgentTools, credentials, signal),
      this.logger,
      options,
    );
  }

  /**
   * The tools this agent may offer a run: the registered actions its
   * configured filter selects, then the peer agents it is configured with.
   */
  public async listTools(
    credentials: BackstageCredentials,
    peerAgentTools: PeerAgentTool[] = [],
  ): Promise<AgentToolDescriptor[]> {
    const actions = await this.getGrantedActions(credentials);
    const peers = peerAgentTools.filter(t =>
      this.agentConfig.peerAgents.includes(t.getName()),
    );
    return [
      ...actions.map(
        (action): AgentToolDescriptor => ({
          name: action.name,
          id: action.id,
          pluginId: action.pluginId,
          title: action.title,
          description: action.description,
          kind: 'action',
          attributes: action.attributes,
        }),
      ),
      ...peers.map(
        (peer): AgentToolDescriptor => ({
          name: peer.getToolName(),
          title: peer.getName(),
          description: peer.getDescription(),
          kind: 'agent',
        }),
      ),
    ];
  }

  /**
   * Describes the model behind the agent, or undefined when its agent type
   * does not say.
   */
  public describeModel(): AgentModelStatus | undefined {
    return this.agentType.describeModel?.();
  }

  /**
   * Probes the model service, or undefined when the agent type cannot.
   */
  public async checkModel(
    signal: AbortSignal,
  ): Promise<AgentModelStatus | undefined> {
    return this.agentType.checkModel?.(signal);
  }

  /**
   * Selects the registered actions the agent's filter grants. Shared by runs
   * and by the tool catalogue, so both always agree.
   */
  private async getGrantedActions(credentials: BackstageCredentials) {
    const actionList = await this.actions.list({ credentials });
    return selectActions(
      actionList.actions,
      this.agentConfig,
      this.logger,
      this.warned,
    );
  }

  private getPeerAgentTools(
    tools: PeerAgentTool[],
    credentials: BackstageCredentials,
    signal?: AbortSignal,
  ) {
    return tools
      .filter(t => this.agentConfig.peerAgents.includes(t.getName()))
      .map(t => new PeerAgentToolInstance(t, credentials, signal));
  }
}
