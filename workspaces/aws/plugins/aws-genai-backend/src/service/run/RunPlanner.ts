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
import { ConflictError, InputError } from '@backstage/errors';
import type {
  AgentApprovalDecision,
  PeerAgentTool,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import type {
  ChatApprovalDecision,
  ChatSession,
  ConversationTurn,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import type { Agent } from '../../agent/Agent';
import type { SearchIndexConfig } from '../../config/config';
import type { SessionStore } from '../../database';
import type { ApprovalAudit } from '../approvalAudit';
import {
  ApprovalState,
  hasUnansweredCall,
  pendingApprovalIds,
  withApprovalStates,
} from './approvalStates';

/** Times a superseded approval is rejected again because the model asked for another. */
const MAX_SUPERSEDE_ROUNDS = 5;

/** Where a run starts in the conversation and what it stores. */
interface BranchPlan {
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

/** Who is asking and what about, as the approval audit records it. */
export interface AuditContext {
  user: string;
  agent: string;
  sessionId: string;
}

/** How a run starts: what the model is sent and from where, and what it may answer. */
export interface RunPlan {
  /** The user can answer approval requests during this run. */
  interactive: boolean;
  /** Where the run sits in the conversation; set only for a stored, non-resuming run. */
  branch?: BranchPlan;
  /** The message the model is sent. */
  prompt: string;
  /** Approved tool call ids, mapped to their approval ids, for the audit. */
  approved: Map<string, string>;
  /** The decisions a resuming run continues with. */
  decisions?: AgentApprovalDecision[];
  /** The stored turn a resuming run continues, with its approvals settled. */
  continueFrom?: { sequence: number; turn: ConversationTurn };
  /** The checkpoint the user turn starts at, so a branch can start there. */
  startCheckpoint?: string;
}

/**
 * Works out where a run starts: a fresh message, a resume after approvals, or
 * a branch, after clearing the approvals a new message supersedes.
 */
export class RunPlanner {
  private readonly sessionStore: SessionStore;
  private readonly audit: ApprovalAudit;
  private readonly logger: LoggerService;
  private readonly peerTools: () => PeerAgentTool[];

  constructor(options: {
    sessionStore: SessionStore;
    audit: ApprovalAudit;
    logger: LoggerService;
    peerTools: () => PeerAgentTool[];
  }) {
    this.sessionStore = options.sessionStore;
    this.audit = options.audit;
    this.logger = options.logger;
    this.peerTools = options.peerTools;
  }

  async plan(input: {
    agent: Agent;
    agentName: string;
    session: ChatSession;
    newSession: boolean;
    principal: string;
    userEntityRef?: CompoundEntityRef;
    credentials: BackstageCredentials;
    signal?: AbortSignal;
    userMessage: string;
    storesTurns: boolean;
    canApprove?: boolean;
    resume?: ChatApprovalDecision[];
    parentMessageId?: string | null;
    regenerate?: boolean;
    messageIds?: { user?: string; assistant?: string };
    enabledActions?: string[];
    searchScope?: { indexes: SearchIndexConfig[]; enabledIndexes: string[] };
    auditContext: AuditContext;
  }): Promise<RunPlan> {
    const {
      agent,
      agentName,
      session,
      newSession,
      principal,
      credentials,
      storesTurns,
      resume,
      auditContext,
    } = input;
    // Only a signed-in user can answer an approval request.
    const interactive = storesTurns && input.canApprove === true;
    let continueFrom: { sequence: number; turn: ConversationTurn } | undefined;
    const plan =
      storesTurns && !resume
        ? await this.planBranch({
            agent,
            agentName,
            session,
            principal,
            newSession,
            userMessage: input.userMessage,
            parentMessageId: input.parentMessageId,
            regenerate: input.regenerate,
            messageIds: input.messageIds,
          })
        : undefined;
    const prompt = plan?.prompt ?? input.userMessage;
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
        enabledActions: input.enabledActions,
        searchScope: input.searchScope,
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
        userEntityRef: input.userEntityRef,
        credentials,
        signal: input.signal,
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
    const startCheckpoint =
      plan?.forkFrom ??
      (newSession
        ? undefined
        : await this.latestCheckpoint(agent, session.sessionId));
    return {
      interactive,
      branch: plan,
      prompt,
      approved,
      decisions,
      continueFrom,
      startCheckpoint,
    };
  }

  /**
   * Checks where a run starts in the conversation. A message that follows
   * another turn than the head, and a regenerated answer, start a branch from
   * the checkpoint recorded for that point.
   */
  private async planBranch(input: {
    agent: Agent;
    agentName: string;
    session: ChatSession;
    principal: string;
    newSession: boolean;
    userMessage: string;
    parentMessageId?: string | null;
    regenerate?: boolean;
    messageIds?: { user?: string; assistant?: string };
  }): Promise<BranchPlan> {
    const { agent, session, userMessage, parentMessageId, messageIds } = input;
    const plan: BranchPlan = {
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
  async latestCheckpoint(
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

  async updateStoredTurn(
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
      this.peerTools(),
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
        this.peerTools(),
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
        this.peerTools(),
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
}
