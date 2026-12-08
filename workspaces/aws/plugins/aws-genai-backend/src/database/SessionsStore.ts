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
  ConversationPart,
  ConversationSummary,
  ConversationTurn,
  ToolInvocation,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import {
  DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { Knex } from 'knex';
import { isNil } from 'lodash';

export type RawDbEntityResultRow = {
  session_id: string;
  principal: string;
  agent: string;
  created: Date;
  ended?: Date;
  last_activity: Date;
  title?: string | null;
  pinned?: boolean | number;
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
function toTurn(row: RawTurnRow): ConversationTurn {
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
  return turn;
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
   * Appends turns to a session the principal owns, in order, advances its
   * activity timestamp and titles it from its first prompt if untitled.
   */
  appendTurns(
    agent: string,
    sessionId: string,
    principal: string,
    turns: ConversationTurn[],
  ): Promise<void>;
  /** Stored turns in order, or undefined if the principal owns no such session. */
  getTurns(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<ConversationTurn[] | undefined>;
  /**
   * The last stored turn with its position, or undefined if the principal owns
   * no such session or it has no turn.
   */
  getLastTurn(
    agent: string,
    sessionId: string,
    principal: string,
  ): Promise<{ sequence: number; turn: ConversationTurn } | undefined>;
  /**
   * Replaces the content, invocations, parts and interrupted flag of the turn
   * at `sequence`, which continues after a pause for approval. Returns false
   * when the principal owns no such turn.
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

      const last = await trx<RawTurnRow>('chat_session_messages')
        .where({ session_id: sessionId })
        .orderBy('sequence', 'desc')
        .first();
      const start = isNil(last) ? 0 : Number(last.sequence) + 1;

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
        })),
      );

      await trx('chat_sessions')
        .where({ session_id: sessionId })
        .update({ last_activity: new Date() });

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

    const rows = await this.db<RawTurnRow>('chat_session_messages')
      .where({ session_id: sessionId })
      .orderBy('sequence', 'asc');

    return rows.map(toTurn);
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
    const row = await this.db<RawTurnRow>('chat_session_messages')
      .where({ session_id: sessionId })
      .orderBy('sequence', 'desc')
      .first();
    return row
      ? { sequence: Number(row.sequence), turn: toTurn(row) }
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
