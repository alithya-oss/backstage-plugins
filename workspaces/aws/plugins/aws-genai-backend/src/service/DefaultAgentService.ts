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
  BackstageServicePrincipal,
  BackstageUserPrincipal,
  LoggerService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { AgentService } from './types';
import { Config } from '@backstage/config';
import { v4 as uuidv4 } from 'uuid';
import { Toolkit } from '../tools/Toolkit';
import { CompoundEntityRef, parseEntityRef } from '@backstage/catalog-model';
import {
  readAgentsConfig,
  readChatLimits,
  ChatLimits,
  readChatContextAnnotations,
  readSearchIndexes,
  SearchIndexConfig,
} from '../config/config';
import { describeSearchIndexes } from '../search';
import { Agent } from '../agent/Agent';
import {
  AgentTypeFactory,
  PeerAgentRunner,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import {
  AgentModelStatus,
  AgentToolDescriptor,
  ChatContext,
  ChatEvent,
  ChatSession,
  ConversationSummary,
  ConversationTurn,
  GenerateResponse,
  SearchIndexDescriptor,
  SyncResponse,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { SessionStore } from '../database';
import { ConflictError, NotFoundError } from '@backstage/errors';
import { recordTurns } from './recordTurns';
import {
  DEFAULT_MAX_REASONING_CHARS,
  DEFAULT_MAX_TOOL_OUTPUT_BYTES,
  limitToolOutputs,
  onSettled,
} from './limits';
import { ActionsService } from '@backstage/backend-plugin-api/alpha';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { createChatContextResolver } from './chatContext';
import { PeerAgentTool } from '@alithya-oss/backstage-plugins-aws-genai-node';

const MODEL_CHECK_CACHE_MS = 30_000;
const UNKNOWN_MODEL: AgentModelStatus = {
  provider: 'unknown',
  status: 'unknown',
};
export class DefaultAgentService implements AgentService {
  private readonly modelChecks = new Map<
    string,
    { at: number; status: AgentModelStatus }
  >();
  public constructor(
    private readonly logger: LoggerService,
    private readonly userInfo: UserInfoService,
    private readonly agents: Map<string, Agent>,
    private readonly sessionStore: SessionStore,
    private readonly searchIndexes: SearchIndexConfig[] = [],
    private readonly resolveContext?: (
      context: ChatContext,
      credentials: BackstageCredentials,
    ) => Promise<string | undefined>,
    private readonly limits: ChatLimits = {
      maxToolOutputBytes: DEFAULT_MAX_TOOL_OUTPUT_BYTES,
      maxReasoningChars: DEFAULT_MAX_REASONING_CHARS,
    },
  ) {}

  /** Sessions with a run in flight; a second run on one is refused. */
  private readonly inFlight = new Set<string>();

  static async fromConfig(
    config: Config,
    options: {
      agentTypeFactories: AgentTypeFactory[];
      toolkit: Toolkit;
      userInfo: UserInfoService;
      logger: LoggerService;
      sessionStore: SessionStore;
      actions: ActionsService;
      catalog?: CatalogService;
    },
  ) {
    const agentTypeFactoryMap = new Map(
      options.agentTypeFactories.map(factory => [
        factory.getTypeName(),
        factory,
      ]),
    );

    const agentConfigs = readAgentsConfig(config);
    const agents = new Map<string, Agent>();

    for (const agentConfig of agentConfigs) {
      let agentTypeFactory: AgentTypeFactory | undefined;

      if (!agentConfig.type) {
        if (agentTypeFactoryMap.size === 1) {
          agentTypeFactory = agentTypeFactoryMap.values().next().value!;
        } else {
          throw new Error(
            `Agent type not specified for agent ${agentConfig.name}`,
          );
        }
      } else {
        agentTypeFactory = agentTypeFactoryMap.get(agentConfig.type);
      }

      if (!agentTypeFactory) {
        throw new Error(`Unknown agent type ${agentConfig.type}`);
      }

      const agent = await Agent.fromConfig(
        agentConfig,
        agentTypeFactory,
        options.toolkit,
        options.actions,
        options.logger.child({
          agent: agentConfig.name,
        }),
      );

      agents.set(agent.getName(), agent);
    }

    const service = new DefaultAgentService(
      options.logger,
      options.userInfo,
      agents,
      options.sessionStore,
      readSearchIndexes(config),
      options.catalog
        ? createChatContextResolver({
            catalog: options.catalog,
            logger: options.logger,
            contextAnnotations: readChatContextAnnotations(config),
          })
        : undefined,
      readChatLimits(config),
    );

    return service;
  }

  getAgents(): Agent[] {
    return Array.from(this.agents.values());
  }

  async stream(
    userMessage: string,
    options: {
      agentName: string;
      sessionId?: string;
      enabledSearchIndexes?: string[];
      credentials: BackstageCredentials<
        BackstageUserPrincipal | BackstageServicePrincipal
      >;
      signal?: AbortSignal;
      enabledActions?: string[];
      context?: ChatContext;
    },
  ): Promise<ReadableStream<ChatEvent>> {
    const {
      agentName,
      sessionId,
      credentials,
      signal,
      enabledActions,
      enabledSearchIndexes,
      context,
    } = options;

    let newSession = false;
    let session: ChatSession;

    const { principal, userEntityRef } = await this.getUserEntityRef(
      credentials,
    );

    const agent = this.getActualAgent(options.agentName);

    if (!sessionId) {
      session = await this.makeSession(agentName, principal, false);

      newSession = true;
    } else {
      const sessionResult = await this.getSession(
        agentName,
        principal,
        sessionId,
      );

      if (!sessionResult) {
        throw new NotFoundError(
          `Session ${sessionId} not found for agent ${agentName}`,
        );
      }

      if (sessionResult.ended) {
        throw new ConflictError(`Session ${sessionId} has ended`);
      }

      session = sessionResult;
    }

    // One run at a time per conversation: the checkpoint and the stored turns
    // would interleave otherwise.
    if (this.inFlight.has(session.sessionId)) {
      throw new ConflictError(
        `Session ${session.sessionId} already has a run in flight`,
      );
    }
    this.inFlight.add(session.sessionId);
    const release = () => {
      this.inFlight.delete(session.sessionId);
    };

    try {
      // Shown to the model for this run only. Turns and titles keep the raw
      // user message.
      const runContext =
        context && this.resolveContext
          ? await this.resolveContext(context, credentials)
          : undefined;

      const agentStream = await agent.stream(
        userMessage,
        session.sessionId,
        newSession,
        this.getPeerAgentTools(),
        {
          userEntityRef,
          credentials,
          signal,
          ...(runContext !== undefined && { runContext }),
          ...(enabledActions !== undefined && { enabledActions }),
          ...(enabledSearchIndexes && {
            searchScope: {
              indexes: this.searchIndexes,
              enabledIndexes: enabledSearchIndexes,
            },
          }),
        },
      );

      const stream = limitToolOutputs(
        agentStream,
        this.limits.maxToolOutputBytes,
      );

      // Only an authenticated end user's conversations are kept.
      if (credentials.principal.type !== 'user') {
        return onSettled(stream, release);
      }

      return onSettled(
        recordTurns(
          stream,
          userMessage,
          turns =>
            this.sessionStore.appendTurns(
              agentName,
              session.sessionId,
              principal,
              turns,
            ),
          error =>
            this.logger.error(
              `Failed to store turns of session ${session.sessionId}: ${error}`,
            ),
          { maxReasoningChars: this.limits.maxReasoningChars },
        ),
        release,
      );
    } catch (e) {
      release();
      throw e;
    }
  }

  async getConversations(options: {
    agentName: string;
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >;
    limit?: number;
  }): Promise<ConversationSummary[]> {
    const { agentName, credentials, limit } = options;

    const { principal } = await this.getUserEntityRef(credentials);

    return this.sessionStore.getRecentConversations(
      agentName,
      principal,
      limit,
    );
  }

  async getConversationTurns(options: {
    agentName: string;
    sessionId: string;
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >;
  }): Promise<ConversationTurn[] | undefined> {
    const { agentName, sessionId, credentials } = options;

    const { principal } = await this.getUserEntityRef(credentials);

    return this.sessionStore.getTurns(agentName, sessionId, principal);
  }

  getModelStatus(agentName: string): AgentModelStatus {
    return this.getKnownAgent(agentName).describeModel() ?? UNKNOWN_MODEL;
  }
  async checkModel(agentName: string): Promise<AgentModelStatus> {
    const agent = this.getKnownAgent(agentName);
    const cached = this.modelChecks.get(agentName);
    if (cached && Date.now() - cached.at < MODEL_CHECK_CACHE_MS) {
      return cached.status;
    }
    const status = (await agent.checkModel(AbortSignal.timeout(10_000))) ??
      agent.describeModel() ?? { ...UNKNOWN_MODEL };
    this.modelChecks.set(agentName, { at: Date.now(), status });
    return status;
  }
  async renameConversation(options: {
    agentName: string;
    sessionId: string;
    title: string;
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >;
  }): Promise<void> {
    const { agentName, sessionId, title, credentials } = options;
    const { principal } = await this.getUserEntityRef(credentials);
    this.requireOwned(
      await this.sessionStore.renameSession(
        agentName,
        sessionId,
        principal,
        title,
      ),
      sessionId,
    );
  }
  async setConversationPinned(options: {
    agentName: string;
    sessionId: string;
    pinned: boolean;
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >;
  }): Promise<void> {
    const { agentName, sessionId, pinned, credentials } = options;
    const { principal } = await this.getUserEntityRef(credentials);
    this.requireOwned(
      await this.sessionStore.setPinned(
        agentName,
        sessionId,
        principal,
        pinned,
      ),
      sessionId,
    );
  }
  async deleteConversation(options: {
    agentName: string;
    sessionId: string;
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >;
  }): Promise<void> {
    const { agentName, sessionId, credentials } = options;
    const { principal } = await this.getUserEntityRef(credentials);
    this.requireOwned(
      await this.sessionStore.deleteSession(agentName, sessionId, principal),
      sessionId,
    );
  }
  private requireOwned(owned: boolean, sessionId: string) {
    if (!owned) {
      throw new NotFoundError(`Conversation ${sessionId} not found`);
    }
  }
  private getKnownAgent(agentName: string): Agent {
    const agent = this.agents.get(agentName);
    if (!agent) {
      throw new NotFoundError(`Agent ${agentName} not found`);
    }
    return agent;
  }
  async getSearchIndexes(
    agentName: string,
    credentials: BackstageCredentials,
  ): Promise<SearchIndexDescriptor[]> {
    const agent = this.getActualAgent(agentName);

    return describeSearchIndexes(
      this.searchIndexes,
      await agent.getGrantedActionNames(credentials),
    );
  }

  async listAgentTools(options: {
    agentName: string;
    credentials: BackstageCredentials;
  }): Promise<AgentToolDescriptor[]> {
    const agent = this.agents.get(options.agentName);

    if (!agent) {
      throw new NotFoundError(`Agent ${options.agentName} not found`);
    }

    return agent.listTools(options.credentials, this.getPeerAgentTools());
  }

  async getUserSession(options: {
    agentName: string;
    sessionId: string;
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >;
  }): Promise<ChatSession | undefined> {
    const { agentName, sessionId, credentials } = options;

    const { principal } = await this.getUserEntityRef(credentials);

    return this.sessionStore.getSession(agentName, sessionId, principal);
  }

  async createSession(options: {
    agentName: string;
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >;
  }): Promise<ChatSession> {
    const { agentName, credentials } = options;

    const { principal } = await this.getUserEntityRef(credentials);

    return this.makeSession(agentName, principal, false);
  }

  async endSession(options: {
    agentName: string;
    sessionId: string;
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >;
  }): Promise<void> {
    const { agentName, sessionId, credentials } = options;

    const { principal } = await this.getUserEntityRef(credentials);

    await this.sessionStore.endSession(agentName, sessionId, principal);
  }

  async sync(
    userMessage: string,
    options: {
      agentName: string;
      sessionId?: string;
      credentials: BackstageCredentials<
        BackstageUserPrincipal | BackstageServicePrincipal
      >;
      signal?: AbortSignal;
    },
  ): Promise<SyncResponse> {
    const { agentName, credentials, signal } = options;

    const { principal, userEntityRef } = await this.getUserEntityRef(
      credentials,
    );

    const agent = this.getActualAgent(agentName);

    const session = await this.makeSession(agentName, principal, true);

    const output = agent.generate(
      userMessage,
      session.sessionId,
      this.getPeerAgentTools(),
      {
        userEntityRef,
        credentials,
        signal,
      },
    );

    return {
      output,
      sessionId: session.sessionId,
    };
  }

  async generate(
    prompt: string,
    options: {
      responseFormat?: Record<string, any>;
      agentName: string;
      credentials: BackstageCredentials<
        BackstageUserPrincipal | BackstageServicePrincipal
      >;
      signal?: AbortSignal;
    },
  ): Promise<GenerateResponse> {
    const { responseFormat, agentName, credentials, signal } = options;

    const { principal, userEntityRef } = await this.getUserEntityRef(
      credentials,
    );

    const agent = this.getActualAgent(agentName);

    const session = await this.makeSession(agentName, principal, true);

    return agent.generate(prompt, session.sessionId, this.getPeerAgentTools(), {
      userEntityRef,
      credentials,
      responseFormat,
      signal,
    });
  }

  private getActualAgent(agentName: string): Agent {
    const agent = this.agents.get(agentName);

    if (!agent) {
      throw new Error(`Agent ${agentName} not found`);
    }

    return agent;
  }

  public getAgent(agent: string): Agent | undefined {
    return this.agents.get(agent);
  }

  private makeSession(agent: string, principal: string, ended: boolean) {
    const sessionId = uuidv4();

    this.logger.info(`Generated session ${sessionId}`);

    return this.sessionStore.createSession({
      agent,
      principal,
      sessionId,
      ended,
    });
  }

  private getSession(agent: string, principal: string, sessionId: string) {
    this.logger.info(`Generated session ${sessionId}`);

    return this.sessionStore.getSession(agent, sessionId, principal);
  }

  private async getUserEntityRef(
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >,
  ): Promise<{ userEntityRef?: CompoundEntityRef; principal: string }> {
    if (credentials.principal.type === 'service') {
      return { principal: `service:credentials.principal` };
    }

    const userInfo = await this.userInfo.getUserInfo(credentials);

    const userEntityRef = parseEntityRef(userInfo.userEntityRef);

    return {
      userEntityRef,
      principal: `user:${userEntityRef.namespace}/${userEntityRef.name}`,
    };
  }

  private getPeerAgentTools() {
    return Array.from(this.agents.values()).map(
      a =>
        new PeerAgentTool(
          a.getName(),
          a.getDescription(),
          this.getPeerAgentRunner(),
        ),
    );
  }

  private getPeerAgentRunner(): PeerAgentRunner {
    return {
      invoke: async (
        name: string,
        prompt: string,
        credentials: BackstageCredentials<
          BackstageUserPrincipal | BackstageServicePrincipal
        >,
        signal?: AbortSignal,
      ) => {
        return this.generate(prompt, {
          agentName: name,
          credentials,
          signal,
        });
      },
    };
  }
}
