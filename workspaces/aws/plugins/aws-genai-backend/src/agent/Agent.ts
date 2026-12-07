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

import { SearchIndexConfig } from '../config/config';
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
  AgentConfig,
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

    return new Agent(agentConfig, agentType, logger, actions);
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
    },
  ): Promise<ReadableStream<ChatEvent>> {
    // The selections are applied here, so the agent type never sees the fields.
    const { enabledActions, searchScope, ...agentOptions } = options;
    const { credentials, signal } = agentOptions;

    const granted = await this.getGrantedActions(credentials);
    const selected = enabledActions
      ? granted.filter(
          action =>
            enabledActions.includes(action.id) ||
            enabledActions.includes(action.name),
        )
      : granted;
    const actions = applySearchIndexScope(
      selected,
      searchScope?.indexes ?? [],
      searchScope?.enabledIndexes,
    );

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
