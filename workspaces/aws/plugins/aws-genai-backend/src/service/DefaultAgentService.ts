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
  AgentApprovalDecision,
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
  ConversationPart,
  ConversationSummary,
  ConversationTurn,
  GenerateResponse,
  SearchIndexDescriptor,
  SyncResponse,
  ToolApproval,
  ToolInvocation,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { SessionStore } from '../database';
import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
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

const MODEL_CHECK_CACHE_MS = 30_000;
/** Times a superseded approval is rejected again because the model asked for another. */
const MAX_SUPERSEDE_ROUNDS = 5;

type ApprovalState = ToolApproval['state'];

/**
 * Copies a stored assistant turn with the approval of each listed tool call
 * moved to a new state.
 */
function withApprovalStates(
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
function hasUnansweredCall(turn: ConversationTurn): boolean {
  return (turn.parts ?? []).some(
    part =>
      part.type === 'tool-call' &&
      part.approval !== undefined &&
      part.output === undefined,
  );
}
/** Where a run starts in the conversation and what it stores. */
interface RunPlan {
  /** The stored turn the run's turns follow; undefined in a new session. */
  parentId?: string | null;
  /** A branch starts here: the run forks from this checkpoint. */
  forkFrom?: string;
  /** The fork is before any message, so the system prompt is sent again. */
  restart: boolean;
  /** The message the model is sent. */
  prompt: string;
  /** False when the run answers a stored user turn again. */
  storesPrompt: boolean;
}
function pendingApprovalIds(turn: ConversationTurn): string[] {
  return (turn.parts ?? []).flatMap(part =>
    part.type === 'tool-call' && part.approval?.state === 'pending'
      ? [part.approval.id]
      : [],
  );
}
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
  }
  private readonly audit: ApprovalAudit;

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
    const branching = parentMessageId !== undefined || regenerate === true;
    let newSession = false;
    let session: ChatSession;
    const { principal, userEntityRef } = await this.getUserEntityRef(
      credentials,
    );
    const agent = this.getActualAgent(options.agentName);
    if (resume && !sessionId) {
      throw new InputError('Approvals can only be given on a conversation');
    }
    if (resume && (branching || messageIds)) {
      throw new InputError('Approvals cannot start a branch');
    }
    if (!sessionId && (typeof parentMessageId === 'string' || regenerate)) {
      throw new InputError('A branch can only start on a conversation');
    }
    if (branching && credentials.principal.type !== 'user') {
      throw new InputError('Only a signed-in user can start a branch');
    }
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
      // Only a signed-in user can answer an approval request.
      const interactive = storesTurns && canApprove === true;
      let continueFrom:
        | { sequence: number; turn: ConversationTurn }
        | undefined;
      const plan =
        storesTurns && !resume
          ? await this.planRun({
              agent,
              agentName,
              session,
              principal,
              newSession,
              userMessage,
              parentMessageId,
              regenerate,
              messageIds,
            })
          : undefined;
      const prompt = plan?.prompt ?? userMessage;
      const approved = new Map<string, string>();
      let decisions: AgentApprovalDecision[] | undefined;
      if (resume) {
        const prepared = await this.prepareResume({
          agent,
          agentName,
          session,
          principal,
          credentials,
          resume,
          enabledActions,
          searchScope,
          storesTurns,
          auditContext,
        });
        decisions = prepared.decisions;
        continueFrom = prepared.continueFrom;
        prepared.approved.forEach((approvalId, toolCallId) =>
          approved.set(toolCallId, approvalId),
        );
      } else if (!newSession && storesTurns) {
        // The model must see an answer to every tool call it made before it
        // is sent another message.
        await this.supersedePending({
          agent,
          agentName,
          session,
          principal,
          userEntityRef,
          credentials,
          signal,
          auditContext,
        });
      }
      if (plan && !newSession && plan.forkFrom === undefined) {
        plan.forkFrom = await this.branchToContinue(
          agent,
          agentName,
          session.sessionId,
          principal,
        );
      }
      // The checkpoint the user turn starts at, so a branch can start there.
      const startCheckpoint =
        plan?.forkFrom ??
        (newSession
          ? undefined
          : await this.latestCheckpoint(agent, session.sessionId));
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
              const checkpointId = await this.latestCheckpoint(
                agent,
                session.sessionId,
              );
              if (continueFrom) {
                await this.updateStoredTurn(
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

  /**
   * Checks where a run starts in the conversation. A message that follows
   * another turn than the head, and a regenerated answer, start a branch from
   * the checkpoint recorded for that point.
   */
  private async planRun(input: {
    agent: Agent;
    agentName: string;
    session: ChatSession;
    principal: string;
    newSession: boolean;
    userMessage: string;
    parentMessageId?: string | null;
    regenerate?: boolean;
    messageIds?: { user?: string; assistant?: string };
  }): Promise<RunPlan> {
    const { agent, session, userMessage, parentMessageId, messageIds } = input;
    const plan: RunPlan = {
      restart: false,
      prompt: userMessage,
      storesPrompt: true,
    };
    // A message after the head needs no look at the other branches. A taken
    // id then fails the store's unique index, which only the client's own
    // turns can collide with.
    if (
      input.newSession ||
      (parentMessageId === undefined && !input.regenerate)
    ) {
      return plan;
    }
    const branches = await this.sessionStore.getBranches(
      input.agentName,
      session.sessionId,
      input.principal,
    );
    const turns = branches?.turns ?? [];
    const byId = new Map(turns.map(turn => [turn.id!, turn]));
    for (const id of [messageIds?.user, messageIds?.assistant]) {
      if (id !== undefined && byId.has(id)) {
        throw new InputError(`Message id ${id} is already taken`);
      }
    }
    const head = branches?.headId ?? null;
    const resumable = async (checkpointId: string | undefined) =>
      checkpointId !== undefined &&
      (await agent.hasCheckpoint(session.sessionId, checkpointId));
    const first = () => agent.getCheckpointId(session.sessionId, 'first');
    if (input.regenerate) {
      const asked = parentMessageId ? byId.get(parentMessageId) : undefined;
      if (asked?.role !== 'user') {
        throw new InputError('regenerate needs the id of a stored user turn');
      }
      const restart = asked.parentId === null;
      const from = asked.checkpointId ?? (restart ? await first() : undefined);
      if (!(await resumable(from))) {
        throw new ConflictError('This answer can no longer be regenerated');
      }
      return {
        parentId: asked.id!,
        forkFrom: from,
        restart,
        prompt: asked.content,
        storesPrompt: false,
      };
    }
    if (parentMessageId === undefined || parentMessageId === head) {
      plan.parentId = head;
      return plan;
    }
    if (parentMessageId === null) {
      const from = await first();
      if (!(await resumable(from))) {
        throw new ConflictError('This message can no longer be edited');
      }
      return { ...plan, parentId: null, forkFrom: from, restart: true };
    }
    const parent = byId.get(parentMessageId);
    if (parent?.role !== 'assistant') {
      throw new InputError(
        'parentMessageId must be the id of a stored assistant turn',
      );
    }
    // The checkpoint a user turn after the parent started at is where the
    // model had seen the parent, answers to its tool calls included.
    const next = turns.find(
      turn =>
        turn.parentId === parent.id &&
        turn.role === 'user' &&
        turn.checkpointId !== undefined,
    );
    const from =
      next?.checkpointId ??
      (hasUnansweredCall(parent) ? undefined : parent.checkpointId);
    if (!(await resumable(from))) {
      throw new ConflictError('This message can no longer be edited');
    }
    return { ...plan, parentId: parent.id!, forkFrom: from };
  }

  /**
   * The checkpoint to continue the head branch from when the agent's latest
   * checkpoint belongs to another branch, after the user switched branches.
   */
  private async branchToContinue(
    agent: Agent,
    agentName: string,
    sessionId: string,
    principal: string,
  ): Promise<string | undefined> {
    const head = await this.sessionStore.getLastTurn(
      agentName,
      sessionId,
      principal,
    );
    const checkpointId = head?.turn.checkpointId;
    if (
      head?.turn.role !== 'assistant' ||
      !checkpointId ||
      hasUnansweredCall(head.turn)
    ) {
      return undefined;
    }
    const latest = await this.latestCheckpoint(agent, sessionId);
    return latest &&
      latest !== checkpointId &&
      (await agent.hasCheckpoint(sessionId, checkpointId))
      ? checkpointId
      : undefined;
  }

  /** The agent's latest checkpoint of a conversation, if it can tell. */
  private async latestCheckpoint(
    agent: Agent,
    sessionId: string,
  ): Promise<string | undefined> {
    try {
      return await agent.getCheckpointId(sessionId, 'latest');
    } catch (error) {
      this.logger.warn(`Could not read the latest checkpoint: ${error}`);
      return undefined;
    }
  }

  private async updateStoredTurn(
    agentName: string,
    sessionId: string,
    principal: string,
    sequence: number,
    turn: ConversationTurn,
  ) {
    if (
      !(await this.sessionStore.updateTurn(
        agentName,
        sessionId,
        principal,
        sequence,
        turn,
      ))
    ) {
      throw new Error(`Turn ${sequence} of session ${sessionId} not found`);
    }
  }

  /**
   * Checks a resuming request against the conversation and turns it into the
   * decisions the run continues with. Expired requests become rejections.
   */
  private async prepareResume(input: {
    agent: Agent;
    agentName: string;
    session: ChatSession;
    principal: string;
    credentials: BackstageCredentials;
    resume: ChatApprovalDecision[];
    enabledActions?: string[];
    searchScope?: { indexes: SearchIndexConfig[]; enabledIndexes: string[] };
    storesTurns: boolean;
    auditContext: { user: string; agent: string; sessionId: string };
  }): Promise<{
    decisions: AgentApprovalDecision[];
    approved: Map<string, string>;
    continueFrom?: { sequence: number; turn: ConversationTurn };
  }> {
    const { agent, agentName, session, principal, resume, auditContext } =
      input;
    const paused = input.storesTurns
      ? await this.findPausedTurn(agentName, session.sessionId, principal)
      : undefined;
    const pending = await agent.getPendingApprovals(
      session.sessionId,
      this.getPeerAgentTools(),
      {
        credentials: input.credentials,
        enabledActions: input.enabledActions,
        searchScope: input.searchScope,
      },
    );
    const byId = new Map(pending.map(p => [p.approvalId, p]));
    if (byId.size === 0) {
      this.logger.warn('Tool approval refused: nothing is pending', {
        ...auditContext,
      });
      throw new ConflictError(
        paused
          ? 'This approval can no longer be given'
          : 'There is no pending approval',
      );
    }
    const answered = new Set(resume.map(d => d.approvalId));
    if (
      resume.some(d => !byId.has(d.approvalId)) ||
      pending.some(p => !answered.has(p.approvalId))
    ) {
      this.logger.warn('Tool approval refused: unknown or missing approval', {
        ...auditContext,
      });
      throw new ConflictError(
        'There is no pending approval for this answer, or an approval is left unanswered',
      );
    }
    const decisions: AgentApprovalDecision[] = [];
    const approved = new Map<string, string>();
    const states = new Map<string, { state: ApprovalState; reason?: string }>();
    for (const answer of resume) {
      const request = byId.get(answer.approvalId)!;
      const expired =
        request.expiresAt !== undefined &&
        Date.now() > Date.parse(request.expiresAt);
      if (answer.decision === 'approve' && !request.available) {
        this.logger.warn('Tool approval refused: action unavailable', {
          ...auditContext,
          approvalId: answer.approvalId,
          action: request.action ?? null,
        });
        throw new ConflictError(
          `The action ${
            request.action ?? request.name
          } is no longer available to this run`,
        );
      }
      const decision =
        answer.decision === 'approve' && expired ? 'reject' : answer.decision;
      const reason =
        answer.decision === 'approve' && expired ? 'expired' : answer.reason;
      decisions.push({
        approvalId: answer.approvalId,
        decision,
        ...(reason && { reason }),
      });
      let state: ApprovalState =
        decision === 'approve' ? 'approved' : 'rejected';
      if (expired) {
        state = 'expired';
      }
      states.set(answer.approvalId, {
        state,
        ...(reason && { reason }),
      });
      if (decision === 'approve') {
        approved.set(request.toolCallId, answer.approvalId);
      }
      await this.audit.decided(auditContext, {
        approvalId: answer.approvalId,
        action: request.action,
        decision,
        reason,
      });
    }
    return {
      decisions,
      approved,
      continueFrom: paused && {
        sequence: paused.sequence,
        turn: withApprovalStates(paused.turn, states),
      },
    };
  }

  /**
   * The stored assistant turn that is waiting for approvals, if the last turn
   * of the conversation is one.
   */
  private async findPausedTurn(
    agentName: string,
    sessionId: string,
    principal: string,
  ) {
    const last = await this.sessionStore.getLastTurn(
      agentName,
      sessionId,
      principal,
    );
    return last?.turn.role === 'assistant' &&
      pendingApprovalIds(last.turn).length > 0
      ? last
      : undefined;
  }

  /**
   * Rejects the approvals a conversation waits for before it takes a new
   * message: a tool call left without a result makes the model service refuse
   * the next request.
   */
  private async supersedePending(input: {
    agent: Agent;
    agentName: string;
    session: ChatSession;
    principal: string;
    userEntityRef?: CompoundEntityRef;
    credentials: BackstageCredentials;
    signal?: AbortSignal;
    auditContext: { user: string; agent: string; sessionId: string };
  }) {
    const { agent, agentName, session, principal, credentials } = input;
    const paused = await this.findPausedTurn(
      agentName,
      session.sessionId,
      principal,
    );
    if (!paused) {
      return;
    }
    const states = new Map<string, { state: ApprovalState; reason?: string }>();
    for (let round = 0; ; round++) {
      const pending = await agent.getPendingApprovals(
        session.sessionId,
        this.getPeerAgentTools(),
        { credentials },
      );
      if (pending.length === 0) {
        break;
      }
      if (round >= MAX_SUPERSEDE_ROUNDS) {
        throw new ConflictError(
          'The pending approvals of this conversation could not be cleared',
        );
      }
      const decisions = pending.map(
        (p): AgentApprovalDecision => ({
          approvalId: p.approvalId,
          decision: 'reject',
          reason: 'superseded',
        }),
      );
      for (const p of pending) {
        states.set(p.approvalId, { state: 'superseded', reason: 'superseded' });
        await this.audit.decided(input.auditContext, {
          approvalId: p.approvalId,
          action: p.action,
          decision: 'reject',
          reason: 'superseded',
        });
      }
      // The model answers the rejection. That answer is not shown or stored.
      const drained = await agent.stream(
        '',
        session.sessionId,
        false,
        this.getPeerAgentTools(),
        {
          userEntityRef: input.userEntityRef,
          credentials,
          signal: input.signal,
          resume: decisions,
          approval: { interactive: true },
        },
      );
      const reader = drained.getReader();
      try {
        while (!(await reader.read()).done);
      } finally {
        reader.releaseLock();
      }
    }
    // Whatever the checkpoint held, nothing of this turn can be approved now.
    for (const id of pendingApprovalIds(paused.turn)) {
      if (!states.has(id)) {
        states.set(id, { state: 'superseded', reason: 'superseded' });
      }
    }
    await this.updateStoredTurn(
      agentName,
      session.sessionId,
      principal,
      paused.sequence,
      withApprovalStates(paused.turn, states),
    );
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
