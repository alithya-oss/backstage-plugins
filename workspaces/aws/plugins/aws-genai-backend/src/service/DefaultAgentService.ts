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
  AuditorService,
  BackstageUserPrincipal,
  LoggerService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { AgentService } from './types';
import { Config } from '@backstage/config';
import { v4 as uuidv4 } from 'uuid';
import { Toolkit } from '../tools/Toolkit';
import {
  CompoundEntityRef,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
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
import { SessionStore } from '../database';
import { ConflictError, NotFoundError } from '@backstage/errors';
import { withFollowUps } from './followUps';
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
import { ApprovalAudit } from './approvalAudit';
import {
  GenaiSourceExtractor,
  PeerAgentTool,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import { builtInSourceExtractors, extractSources } from './sources';
import { validateRunRequest } from './run/validateRunRequest';
import { RunLock } from './run/RunLock';
import { RunPlanner } from './run/RunPlanner';
import { pendingApprovalIds, withApprovalStates } from './run/approvalStates';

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
    auditor?: AuditorService,
    private readonly sourceExtractors: GenaiSourceExtractor[] = builtInSourceExtractors,
  ) {
    this.audit = new ApprovalAudit(logger, auditor);
    this.planner = new RunPlanner({
      sessionStore,
      audit: this.audit,
      logger,
      peerTools: () => this.getPeerAgentTools(),
    });
  }
  private readonly audit: ApprovalAudit;
  private readonly planner: RunPlanner;

  /** Sessions with a run in flight; a second run on one is refused. */
  private readonly runLock = new RunLock();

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
      auditor?: AuditorService;
      sourceExtractors?: GenaiSourceExtractor[];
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
      options.auditor,
      [...builtInSourceExtractors, ...(options.sourceExtractors ?? [])],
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
      resume?: ChatApprovalDecision[];
      canApprove?: boolean;
      suggestions?: boolean;
      parentMessageId?: string | null;
      regenerate?: boolean;
      messageIds?: { user?: string; assistant?: string };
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
      resume,
      canApprove,
      suggestions,
      parentMessageId,
      regenerate,
      messageIds,
    } = options;
    let newSession = false;
    let session: ChatSession;
    const { principal, userEntityRef } = await this.getUserEntityRef(
      credentials,
    );
    const agent = this.getActualAgent(options.agentName);
    validateRunRequest({
      sessionId,
      resume,
      parentMessageId,
      regenerate,
      messageIds,
      principalType: credentials.principal.type,
    });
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
    const release = this.runLock.acquire(session.sessionId);
    try {
      const storesTurns = credentials.principal.type === 'user';
      const searchScope = enabledSearchIndexes && {
        indexes: this.searchIndexes,
        enabledIndexes: enabledSearchIndexes,
      };
      const auditContext = {
        user: userEntityRef ? stringifyEntityRef(userEntityRef) : principal,
        agent: agentName,
        sessionId: session.sessionId,
      };
      const {
        interactive,
        branch: plan,
        prompt,
        approved,
        decisions,
        continueFrom,
        startCheckpoint,
      } = await this.planner.plan({
        agent,
        agentName,
        session,
        newSession,
        principal,
        userEntityRef,
        credentials,
        signal,
        userMessage,
        storesTurns,
        canApprove,
        resume,
        parentMessageId,
        regenerate,
        messageIds,
        enabledActions,
        searchScope,
        auditContext,
      });
      // Shown to the model for this run only. Turns and titles keep the raw
      // user message.
      const runContext =
        !resume && context && this.resolveContext
          ? await this.resolveContext(context, credentials)
          : undefined;
      const agentStream = await agent.stream(
        resume ? '' : prompt,
        session.sessionId,
        newSession || plan?.restart === true,
        this.getPeerAgentTools(),
        {
          userEntityRef,
          credentials,
          signal,
          ...(plan?.forkFrom && { checkpointId: plan.forkFrom }),
          ...(interactive && { approval: { interactive } }),
          ...(decisions && { resume: decisions }),
          ...(runContext !== undefined && { runContext }),
          ...(enabledActions !== undefined && { enabledActions }),
          ...(searchScope && { searchScope }),
        },
      );
      // Sources are read from the full outputs, before they are cut.
      let actionIds: Promise<Map<string, string>> | undefined;
      const withSources = extractSources(agentStream, {
        extractors: this.sourceExtractors,
        logger: this.logger,
        resolveActionId: async name => {
          actionIds ??= agent.listTools(credentials).then(tools => {
            const ids = new Map<string, string>();
            const ambiguous = new Set<string>();
            for (const tool of tools) {
              if (tool.kind === 'action' && tool.id) {
                if (ids.has(tool.name)) {
                  ambiguous.add(tool.name);
                }
                ids.set(tool.name, tool.id);
              }
            }
            ambiguous.forEach(duplicate => ids.delete(duplicate));
            return ids;
          });
          return (await actionIds).get(name);
        },
        known: continueFrom?.turn.toolInvocations?.map(
          ({ id, name, input }) => ({ id, name, input }),
        ),
      });
      const stream = this.audit.watch(
        limitToolOutputs(withSources, this.limits.maxToolOutputBytes),
        auditContext,
        approved,
      );
      // Follow-ups come after the turns are stored, so waiting for them never
      // delays the record and a client that leaves meanwhile loses only them.
      const withSuggestions = (recorded: ReadableStream<ChatEvent>) =>
        suggestions && !resume && agent.hasFollowUps()
          ? withFollowUps(recorded, {
              generate: (reply, followUp) =>
                agent.suggestFollowUps(
                  { userMessage: prompt, reply },
                  followUp,
                ),
              logger: this.logger,
              signal,
            })
          : recorded;
      // Only an authenticated end user's conversations are kept.
      if (!storesTurns || (resume && !continueFrom)) {
        return onSettled(withSuggestions(stream), release);
      }
      return onSettled(
        withSuggestions(
          recordTurns(
            stream,
            prompt,
            async turns => {
              // Where the run ended, so the conversation can go on from here
              // after another branch ran.
              const checkpointId = await this.planner.latestCheckpoint(
                agent,
                session.sessionId,
              );
              if (continueFrom) {
                await this.planner.updateStoredTurn(
                  agentName,
                  session.sessionId,
                  principal,
                  continueFrom.sequence,
                  { ...turns[0], ...(checkpointId && { checkpointId }) },
                );
                return;
              }
              const [user, assistant] = turns;
              const stored: ConversationTurn[] = [
                {
                  ...assistant,
                  ...(messageIds?.assistant && { id: messageIds.assistant }),
                  ...(checkpointId && { checkpointId }),
                },
              ];
              if (plan?.storesPrompt !== false) {
                stored.unshift({
                  ...user,
                  ...(messageIds?.user && { id: messageIds.user }),
                  ...(startCheckpoint && { checkpointId: startCheckpoint }),
                });
              }
              const parentId = plan?.parentId;
              await (parentId === undefined
                ? this.sessionStore.appendTurns(
                    agentName,
                    session.sessionId,
                    principal,
                    stored,
                  )
                : this.sessionStore.appendTurns(
                    agentName,
                    session.sessionId,
                    principal,
                    stored,
                    { parentId },
                  ));
            },
            error =>
              this.logger.error(
                `Failed to store turns of session ${session.sessionId}: ${error}`,
              ),
            {
              maxReasoningChars: this.limits.maxReasoningChars,
              continueFrom: continueFrom?.turn,
            },
          ),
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

    const turns = await this.sessionStore.getTurns(
      agentName,
      sessionId,
      principal,
    );

    return (
      turns && this.markLostApprovals(agentName, sessionId, turns, credentials)
    );
  }

  async getConversationBranches(options: {
    agentName: string;
    sessionId: string;
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >;
  }): Promise<ConversationBranches | undefined> {
    const { agentName, sessionId, credentials } = options;
    const { principal } = await this.getUserEntityRef(credentials);
    const branches = await this.sessionStore.getBranches(
      agentName,
      sessionId,
      principal,
    );
    if (!branches) {
      return undefined;
    }
    const agent = this.getKnownAgent(agentName);
    let turns = branches.turns;
    const head = turns.find(turn => turn.id === branches.headId);
    if (head) {
      const [marked] = await this.markLostApprovals(
        agentName,
        sessionId,
        [head],
        credentials,
      );
      turns = turns.map(turn => (turn === head ? marked : turn));
    }
    // A branch starts where a user turn started: editing it forks from there,
    // and so does regenerating its answer.
    const first = agent.canBranch()
      ? await agent.getCheckpointId(sessionId, 'first')
      : undefined;
    const checked = new Map<string, boolean>();
    const canStartAt = async (turn: ConversationTurn) => {
      const checkpointId =
        turn.checkpointId ?? (turn.parentId === null ? first : undefined);
      if (!checkpointId) {
        return false;
      }
      if (!checked.has(checkpointId)) {
        checked.set(
          checkpointId,
          await agent.hasCheckpoint(sessionId, checkpointId),
        );
      }
      return checked.get(checkpointId)!;
    };
    const byId = new Map(turns.map(turn => [turn.id, turn]));
    const result: ConversationTurn[] = [];
    for (const turn of turns) {
      const start =
        turn.role === 'user' ? turn : byId.get(turn.parentId ?? undefined);
      result.push({
        ...turn,
        canBranch: start?.role === 'user' ? await canStartAt(start) : false,
      });
    }
    return { ...branches, turns: result };
  }

  async setConversationHead(options: {
    agentName: string;
    sessionId: string;
    messageId: string;
    credentials: BackstageCredentials<
      BackstageUserPrincipal | BackstageServicePrincipal
    >;
  }): Promise<void> {
    const { agentName, sessionId, messageId, credentials } = options;
    const { principal } = await this.getUserEntityRef(credentials);
    this.requireOwned(
      await this.sessionStore.setHead(
        agentName,
        sessionId,
        principal,
        messageId,
      ),
      sessionId,
    );
  }

  /**
   * Marks the approvals of the last turn `lost` when the agent's checkpoint no
   * longer holds them, for example after a restart with an in-memory
   * checkpointer, so the page does not offer a decision that cannot be taken.
   */
  private async markLostApprovals(
    agentName: string,
    sessionId: string,
    turns: ConversationTurn[],
    credentials: BackstageCredentials,
  ): Promise<ConversationTurn[]> {
    const last = turns[turns.length - 1];
    const waiting = last?.role === 'assistant' ? pendingApprovalIds(last) : [];
    if (waiting.length === 0) {
      return turns;
    }
    try {
      const pending = await this.getActualAgent(agentName).getPendingApprovals(
        sessionId,
        this.getPeerAgentTools(),
        {
          credentials,
        },
      );
      const alive = new Set(pending.map(p => p.approvalId));
      const lost = new Map(
        waiting
          .filter(id => !alive.has(id))
          .map(id => [id, { state: 'lost' as const }]),
      );
      return lost.size > 0
        ? [...turns.slice(0, -1), withApprovalStates(last, lost)]
        : turns;
    } catch (error) {
      this.logger.warn(`Could not check the pending approvals: ${error}`);
      return turns;
    }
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
