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
  ChatSession,
  ConversationBranches,
  ConversationPart,
  ConversationSummary,
  ConversationTurn,
  ToolInvocation,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import {
  DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import { Knex } from 'knex';
import { isNil } from 'lodash';
import { v4 as uuidv4 } from 'uuid';

export type RawDbEntityResultRow = {
  session_id: string;
  principal: string;
  agent: string;
  created: Date;
  ended?: Date;
  last_activity: Date;
  title?: string | null;
  pinned?: boolean | number;
  head_message_id?: string | null;
};

type RawTurnRow = {
  session_id: string;
  sequence: number;
  role: string;
  content: string;
  tool_invocations?: string | null;
  parts?: string | null;
  interrupted: boolean | number;
  created: Date;
  message_id?: string | null;
  parent_id?: string | null;
  checkpoint_id?: string | null;
};

/** Longest title stored for a conversation, in characters. */
export const MAX_TITLE_LENGTH = 80;

/** Most conversations a single list call may return. */
export const MAX_RECENT_CONVERSATIONS = 50;

/**
 * Reduces a prompt to a single line within {@link MAX_TITLE_LENGTH}.
 */
export function deriveTitle(prompt: string): string | undefined {
  const line = prompt.replace(/\s+/g, ' ').trim();
  if (!line) {
    return undefined;
  }
  const chars = Array.from(line);
  return chars.length <= MAX_TITLE_LENGTH
    ? line
    : `${chars
        .slice(0, MAX_TITLE_LENGTH - 1)
        .join('')
        .trimEnd()}…`;
}

/**
 * Parts of a turn stored before parts existed: its tool invocations, then its
 * text, which is the order the page showed them in.
 */
function toTurn(
  row: RawTurnRow,
  options: { withCheckpoint?: boolean } = {},
): ConversationTurn {
  const turn: ConversationTurn = {
    role: row.role as ConversationTurn['role'],
    content: row.content,
  };
  if (row.tool_invocations) {
    turn.toolInvocations = JSON.parse(row.tool_invocations) as ToolInvocation[];
  }
  if (row.role === 'assistant') {
    turn.parts = row.parts
      ? (JSON.parse(row.parts) as ConversationPart[])
      : legacyParts(turn);
  }
  if (row.interrupted) {
    turn.interrupted = true;
  }
  turn.id = messageIdOf(row);
  turn.parentId = row.parent_id ?? null;
  if (options.withCheckpoint && row.checkpoint_id) {
    turn.checkpointId = row.checkpoint_id;
  }
  return turn;
}
/** Rows stored before turns had ids are named after their position. */
function messageIdOf(row: RawTurnRow): string {
  return row.message_id ?? `${row.session_id}:${row.sequence}`;
}
/**
 * The branch that ends at `headId`, first turn first. Without a head, the
 * conversation predates branches and is the rows in order.
 */
function branchOf(
  rows: RawTurnRow[],
  headId: string | null | undefined,
): RawTurnRow[] {
  if (!headId) {
    return rows;
  }
  const byId = new Map(rows.map(row => [messageIdOf(row), row]));
  const branch: RawTurnRow[] = [];
  const seen = new Set<string>();
  for (
    let row = byId.get(headId);
    row && !seen.has(messageIdOf(row));
    row = row.parent_id ? byId.get(row.parent_id) : undefined
  ) {
    seen.add(messageIdOf(row));
    branch.unshift(row);
  }
  return branch;
}
function legacyParts(turn: ConversationTurn): ConversationPart[] {
  return [
    ...(turn.toolInvocations ?? []).map(
      (invocation): ConversationPart => ({ type: 'tool-call', ...invocation }),
    ),
    ...(turn.content ? [{ type: 'text' as const, text: turn.content }] : []),
  ];
}

export interface SessionStore {
  createSession({
    agent,
    sessionId,
    principal,
    ended,
  }: {
    agent: string;
    sessionId: string;
    principal: string;
    ended: boolean;
  }): Promise<ChatSession>;
  getSessionsForUser(principal: string): Promise<ChatSession[]>;
  getSession(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<ChatSession | undefined>;
  endSession(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<void>;
  /**
   * Appends turns to a session the principal owns, each following the one
   * before, advances its activity timestamp and titles it from its first
   * prompt if untitled. The first turn follows `parentId`, or the head of the
   * conversation when it is omitted; `null` starts the conversation over. The
   * last turn becomes the head. A turn without an id is given one. Throws
   * InputError when `parentId` is not a turn of the session.
   */
  appendTurns(
    agent: string,
    sessionId: string,
    principal: string,
    turns: ConversationTurn[],
    options?: { parentId?: string | null },
  ): Promise<void>;
  /**
   * The turns of the branch the conversation is on, first turn first, or
   * undefined if the principal owns no such session.
   */
  getTurns(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<ConversationTurn[] | undefined>;
  /**
   * Every stored turn with its checkpoint, parents before children, and the
   * head, or undefined if the principal owns no such session.
   */
  getBranches(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<ConversationBranches | undefined>;
  /**
   * Moves the head of a conversation to one of its turns. Returns false when
   * the principal owns no such session or it has no such turn.
   */
  setHead(
    agent: string,
    sessionId: string,
    principal: string,
    messageId: string,
  ): Promise<boolean>;
  /**
   * The head turn with its position and checkpoint, or undefined if the
   * principal owns no such session or it has no turn.
   */
  getLastTurn(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<{ sequence: number; turn: ConversationTurn } | undefined>;
  /**
   * Replaces the content, invocations, parts and interrupted flag of the turn
   * at `sequence`, which continues after a pause for approval, and its
   * checkpoint when the patch has one. Returns false when the principal owns
   * no such turn.
   */
  updateTurn(
    agent: string,
    sessionId: string,
    principal: string,
    sequence: number,
    patch: ConversationTurn,
  ): Promise<boolean>;
  /**
   * Renames a conversation the principal owns. Returns false when the
   * principal owns no such session.
   */
  renameSession(
    agent: string,
    sessionId: string,
    principal: string,
    title: string,
  ): Promise<boolean>;
  /** Pins or unpins a conversation. Returns false when not owned. */
  setPinned(
    agent: string,
    sessionId: string,
    principal: string,
    pinned: boolean,
  ): Promise<boolean>;
  /**
   * Deletes a conversation with its stored turns. Returns false when not
   * owned.
   */
  deleteSession(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<boolean>;
  /**
   * Titled conversations of the principal with the agent, pinned first, then
   * newest first.
   */
  getRecentConversations(
    agent: string,
    principal: string,
    limit?: number,
  ): Promise<ConversationSummary[]>;
}

const migrationsDir = resolvePackagePath(
  '@alithya-oss/backstage-plugins-aws-genai-backend',
  'migrations',
);

export class DatabaseSessionStore implements SessionStore {
  private constructor(private readonly db: Knex) {}

  static async create({
    database,
    skipMigrations,
  }: {
    database: DatabaseService;
    skipMigrations?: boolean;
  }): Promise<DatabaseSessionStore> {
    const client = await database.getClient();

    if (!database.migrations?.skip && !skipMigrations) {
      await client.migrate.latest({
        directory: migrationsDir,
      });
    }

    return new DatabaseSessionStore(client);
  }

  async createSession({
    agent,
    sessionId,
    principal,
    ended = false,
  }: {
    agent: string;
    sessionId: string;
    principal: string;
    ended: boolean;
  }): Promise<ChatSession> {
    const [result] = await this.db<RawDbEntityResultRow>('chat_sessions')
      .insert({
        session_id: sessionId,
        principal,
        agent: agent,
      })
      .returning('created')
      .returning('last_activity');

    return {
      sessionId: sessionId,
      principal,
      agent: agent,
      created: result.created,
      lastActivity: result.last_activity,
      ended: ended ? new Date() : undefined,
    };
  }

  async endSession(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<void> {
    await this.db<RawDbEntityResultRow>('chat_sessions')
      .where({
        session_id: sessionId,
        agent,
        principal,
      })
      .update({
        ended: new Date(),
      });
  }

  async getSessionsForUser(principal: string): Promise<ChatSession[]> {
    const result = await this.db<RawDbEntityResultRow>('chat_sessions').where({
      principal,
    });

    return result.map(row => ({
      sessionId: row.session_id,
      principal: row.principal,
      agent: row.agent,
      created: row.created,
      ended: row.ended,
      lastActivity: row.last_activity,
    }));
  }

  async getSession(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<ChatSession | undefined> {
    const result = await this.db<RawDbEntityResultRow>('chat_sessions')
      .where({
        session_id: sessionId,
        agent,
        principal,
      })
      .first();

    if (isNil(result)) {
      return undefined;
    }

    return {
      sessionId: result.session_id,
      principal: result.principal,
      agent: result.agent,
      created: result.created,
      ended: result.ended,
      lastActivity: result.last_activity,
    };
  }

  async appendTurns(
    agent: string,
    sessionId: string,
    principal: string,
    turns: ConversationTurn[],
    options: { parentId?: string | null } = {},
  ): Promise<void> {
    if (turns.length === 0) {
      return;
    }
    await this.db.transaction(async trx => {
      const owned = await trx<RawDbEntityResultRow>('chat_sessions')
        .where({ session_id: sessionId, agent, principal })
        .first();
      if (isNil(owned)) {
        throw new Error(`Session ${sessionId} not found for agent ${agent}`);
      }
      const rows = await this.rows(sessionId, trx);
      const last = rows[rows.length - 1];
      const start = isNil(last) ? 0 : Number(last.sequence) + 1;
      let parentId: string | null;
      if (options.parentId === undefined) {
        parentId = owned.head_message_id ?? (last ? messageIdOf(last) : null);
      } else {
        parentId = options.parentId;
        if (
          parentId !== null &&
          !rows.some(row => messageIdOf(row) === parentId)
        ) {
          throw new InputError(
            `Message ${parentId} is not part of session ${sessionId}`,
          );
        }
      }
      const ids = turns.map(turn => turn.id ?? uuidv4());
      await trx('chat_session_messages').insert(
        turns.map((turn, index) => ({
          session_id: sessionId,
          sequence: start + index,
          role: turn.role,
          content: turn.content,
          tool_invocations: turn.toolInvocations?.length
            ? JSON.stringify(turn.toolInvocations)
            : null,
          parts: turn.parts?.length ? JSON.stringify(turn.parts) : null,
          interrupted: Boolean(turn.interrupted),
          message_id: ids[index],
          parent_id: index === 0 ? parentId : ids[index - 1],
          checkpoint_id: turn.checkpointId ?? null,
        })),
      );
      await trx('chat_sessions')
        .where({ session_id: sessionId })
        .update({
          last_activity: new Date(),
          head_message_id: ids[ids.length - 1],
        });

      const firstPrompt = turns.find(t => t.role === 'user');
      const title = firstPrompt && deriveTitle(firstPrompt.content);
      if (title) {
        await trx('chat_sessions')
          .where({ session_id: sessionId })
          .whereNull('title')
          .update({ title });
      }
    });
  }

  async getTurns(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<ConversationTurn[] | undefined> {
    const session = await this.getSession(agent, sessionId, principal);
    if (!session) {
      return undefined;
    }

    return branchOf(
      await this.rows(sessionId),
      await this.headOf(sessionId),
    ).map(row => toTurn(row));
  }
  async getBranches(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<ConversationBranches | undefined> {
    const session = await this.getSession(agent, sessionId, principal);
    if (!session) {
      return undefined;
    }
    const rows = await this.rows(sessionId);
    const head = await this.headOf(sessionId);
    return {
      sessionId,
      headId: head ?? (rows.length ? messageIdOf(rows[rows.length - 1]) : null),
      turns: rows.map(row => toTurn(row, { withCheckpoint: true })),
    };
  }
  async setHead(
    agent: string,
    sessionId: string,
    principal: string,
    messageId: string,
  ): Promise<boolean> {
    return this.db.transaction(async trx => {
      const owned = await trx<RawDbEntityResultRow>('chat_sessions')
        .where({ session_id: sessionId, agent, principal })
        .first();
      if (
        isNil(owned) ||
        !(await this.rows(sessionId, trx)).some(
          row => messageIdOf(row) === messageId,
        )
      ) {
        return false;
      }
      await trx('chat_sessions')
        .where({ session_id: sessionId })
        .update({ head_message_id: messageId });
      return true;
    });
  }
  private async rows(
    sessionId: string,
    db: Knex = this.db,
  ): Promise<RawTurnRow[]> {
    return db<RawTurnRow>('chat_session_messages')
      .where({ session_id: sessionId })
      .orderBy('sequence', 'asc');
  }
  private async headOf(sessionId: string): Promise<string | null | undefined> {
    const row = await this.db<RawDbEntityResultRow>('chat_sessions')
      .where({ session_id: sessionId })
      .select('head_message_id')
      .first();
    return row?.head_message_id;
  }
  async getLastTurn(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<{ sequence: number; turn: ConversationTurn } | undefined> {
    const session = await this.getSession(agent, sessionId, principal);
    if (!session) {
      return undefined;
    }
    const branch = branchOf(
      await this.rows(sessionId),
      await this.headOf(sessionId),
    );
    const row = branch[branch.length - 1];
    return row
      ? {
          sequence: Number(row.sequence),
          turn: toTurn(row, { withCheckpoint: true }),
        }
      : undefined;
  }
  async updateTurn(
    agent: string,
    sessionId: string,
    principal: string,
    sequence: number,
    patch: ConversationTurn,
  ): Promise<boolean> {
    return this.db.transaction(async trx => {
      const owned = await trx<RawDbEntityResultRow>('chat_sessions')
        .where({ session_id: sessionId, agent, principal })
        .first();
      if (isNil(owned)) {
        return false;
      }
      const updated = await trx('chat_session_messages')
        .where({ session_id: sessionId, sequence })
        .update({
          content: patch.content,
          tool_invocations: patch.toolInvocations?.length
            ? JSON.stringify(patch.toolInvocations)
            : null,
          parts: patch.parts?.length ? JSON.stringify(patch.parts) : null,
          interrupted: Boolean(patch.interrupted),
          ...(patch.checkpointId !== undefined && {
            checkpoint_id: patch.checkpointId,
          }),
        });
      if (updated > 0) {
        await trx('chat_sessions')
          .where({ session_id: sessionId })
          .update({ last_activity: new Date() });
      }
      return updated > 0;
    });
  }
  async getRecentConversations(
    agent: string,
    principal: string,
    limit: number = MAX_RECENT_CONVERSATIONS,
  ): Promise<ConversationSummary[]> {
    const bounded = Math.max(
      1,
      Math.min(
        Math.floor(limit) || MAX_RECENT_CONVERSATIONS,
        MAX_RECENT_CONVERSATIONS,
      ),
    );

    const rows = await this.db<RawDbEntityResultRow>('chat_sessions')
      .where({ agent, principal })
      .whereNotNull('title')
      .orderBy([
        { column: 'pinned', order: 'desc' },
        { column: 'last_activity', order: 'desc' },
        { column: 'created', order: 'desc' },
        { column: 'session_id', order: 'desc' },
      ])
      .limit(bounded);

    return rows.map(row => ({
      sessionId: row.session_id,
      title: row.title ?? undefined,
      lastActivity: new Date(row.last_activity).toISOString(),
      ended: row.ended ? new Date(row.ended).toISOString() : undefined,
      pinned: Boolean(row.pinned),
    }));
  }

  async renameSession(
    agent: string,
    sessionId: string,
    principal: string,
    title: string,
  ): Promise<boolean> {
    const updated = await this.db<RawDbEntityResultRow>('chat_sessions')
      .where({ session_id: sessionId, agent, principal })
      .update({ title });
    return updated > 0;
  }

  async setPinned(
    agent: string,
    sessionId: string,
    principal: string,
    pinned: boolean,
  ): Promise<boolean> {
    const updated = await this.db<RawDbEntityResultRow>('chat_sessions')
      .where({ session_id: sessionId, agent, principal })
      .update({ pinned });
    return updated > 0;
  }

  async deleteSession(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<boolean> {
    return this.db.transaction(async trx => {
      const owned = await trx<RawDbEntityResultRow>('chat_sessions')
        .where({ session_id: sessionId, agent, principal })
        .first();
      if (isNil(owned)) {
        return false;
      }
      // Explicit, because SQLite only cascades with foreign keys enabled.
      await trx('chat_session_messages')
        .where({ session_id: sessionId })
        .delete();
      await trx('chat_sessions').where({ session_id: sessionId }).delete();
      return true;
    });
  }
}
