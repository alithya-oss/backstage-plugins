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

import { TestDatabases } from '@backstage/backend-test-utils';
import { Knex } from 'knex';
import { resolvePackagePath } from '@backstage/backend-plugin-api';
import {
  DatabaseSessionStore,
  MAX_RECENT_CONVERSATIONS,
  MAX_TITLE_LENGTH,
  deriveTitle,
} from './SessionsStore';

/* eslint-disable jest/no-standalone-expect */

jest.setTimeout(60_000);

const migrationsDir = resolvePackagePath(
  '@alithya-oss/backstage-plugins-aws-genai-backend',
  'migrations',
);

describe('deriveTitle', () => {
  it('reduces a multi-line prompt to one line', () => {
    expect(deriveTitle('  first\n\n second\tline ')).toBe('first second line');
  });

  it('clips a long prompt within the bounded length', () => {
    const title = deriveTitle('x'.repeat(500))!;
    expect(Array.from(title)).toHaveLength(MAX_TITLE_LENGTH);
    expect(title.endsWith('…')).toBe(true);
  });

  it('gives no title for a blank prompt', () => {
    expect(deriveTitle(' \n ')).toBeUndefined();
  });
});

describe.each(['SQLITE_3', 'POSTGRES_17'] as const)(
  'DatabaseSessionStore on %s',
  databaseId => {
    const databases = TestDatabases.create({ ids: [databaseId] });
    const supported = databases.supports(databaseId);
    const itDb = supported ? it : it.skip;

    async function setup() {
      const knex = await databases.init(databaseId);
      const store = await DatabaseSessionStore.create({
        database: { getClient: async () => knex } as any,
      });
      return { knex, store };
    }

    async function session(
      store: DatabaseSessionStore,
      id: string,
      principal = 'user:default/alice',
      agent = 'agent',
    ) {
      await store.createSession({
        agent,
        sessionId: id,
        principal,
        ended: false,
      });
    }

    itDb('applies and rolls back the migration', async () => {
      const knex: Knex = await databases.init(databaseId);
      await knex.migrate.up({ directory: migrationsDir });
      await knex.migrate.up({ directory: migrationsDir });
      expect(await knex.schema.hasColumn('chat_sessions', 'title')).toBe(true);
      expect(await knex.schema.hasTable('chat_session_messages')).toBe(true);

      await knex.migrate.down({ directory: migrationsDir });
      expect(await knex.schema.hasColumn('chat_sessions', 'title')).toBe(false);
      expect(await knex.schema.hasTable('chat_session_messages')).toBe(false);
      expect(await knex.schema.hasTable('chat_sessions')).toBe(true);

      await knex.migrate.up({ directory: migrationsDir });
      expect(await knex.schema.hasColumn('chat_sessions', 'title')).toBe(true);
      await knex.migrate.latest({ directory: migrationsDir });
      expect(
        await knex.schema.hasColumn('chat_session_messages', 'parts'),
      ).toBe(true);
      expect(
        await knex.schema.hasColumn('chat_session_messages', 'parent_id'),
      ).toBe(true);
      await knex.migrate.down({ directory: migrationsDir });
      expect(
        await knex.schema.hasColumn('chat_session_messages', 'parent_id'),
      ).toBe(false);
      expect(
        await knex.schema.hasColumn('chat_sessions', 'head_message_id'),
      ).toBe(false);
      await knex.migrate.down({ directory: migrationsDir });
      expect(
        await knex.schema.hasColumn('chat_session_messages', 'parts'),
      ).toBe(false);
    });

    itDb('reads and replaces the last turn, only for its owner', async () => {
      const { store } = await setup();
      await session(store, 's1');
      const alice = 'user:default/alice';
      expect(await store.getLastTurn('agent', 's1', alice)).toBeUndefined();
      await store.appendTurns('agent', 's1', alice, [
        { role: 'user', content: 'go' },
        {
          role: 'assistant',
          content: '',
          parts: [
            {
              type: 'tool-call',
              id: 't1',
              name: 'run',
              input: '{}',
              approval: { id: 'a1', state: 'pending', requestedAt: 'then' },
            },
          ],
        },
      ]);
      const last = await store.getLastTurn('agent', 's1', alice);
      expect(last!.sequence).toBe(1);
      expect(last!.turn.parts).toEqual([
        expect.objectContaining({
          approval: expect.objectContaining({ state: 'pending' }),
        }),
      ]);
      expect(
        await store.getLastTurn('agent', 's1', 'user:default/bob'),
      ).toBeUndefined();
      const patch = {
        role: 'assistant' as const,
        content: 'Done.',
        parts: [{ type: 'text' as const, text: 'Done.' }],
      };
      expect(
        await store.updateTurn('agent', 's1', 'user:default/bob', 1, patch),
      ).toBe(false);
      expect(await store.updateTurn('agent', 's1', alice, 9, patch)).toBe(
        false,
      );
      expect(await store.updateTurn('agent', 's1', alice, 1, patch)).toBe(true);
      const turns = await store.getTurns('agent', 's1', alice);
      expect(turns).toHaveLength(2);
      expect(turns![1]).toEqual({
        ...patch,
        id: expect.any(String),
        parentId: turns![0].id,
      });
    });
    itDb('backfills stored turns into one branch', async () => {
      const knex: Knex = await databases.init(databaseId);
      const [, pending] = await knex.migrate.list({
        directory: migrationsDir,
      });
      const before = pending.filter(
        (m: { file: string }) => m.file < '20261001',
      );
      for (let i = 0; i < before.length; i++) {
        await knex.migrate.up({ directory: migrationsDir });
      }
      await knex('chat_sessions').insert({
        session_id: 'old',
        principal: 'user:default/alice',
        agent: 'agent',
      });
      await knex('chat_session_messages').insert(
        ['q1', 'a1', 'q2', 'a2'].map((content, sequence) => ({
          session_id: 'old',
          sequence,
          role: sequence % 2 ? 'assistant' : 'user',
          content,
        })),
      );
      await knex.migrate.latest({ directory: migrationsDir });
      const store = await DatabaseSessionStore.create({
        database: { getClient: async () => knex } as any,
      });
      const alice = 'user:default/alice';
      const branches = await store.getBranches('agent', 'old', alice);
      expect(branches!.headId).toBe('old:3');
      expect(branches!.turns.map(t => [t.id, t.parentId])).toEqual([
        ['old:0', null],
        ['old:1', 'old:0'],
        ['old:2', 'old:1'],
        ['old:3', 'old:2'],
      ]);
      await store.appendTurns('agent', 'old', alice, [
        { role: 'user', content: 'q3' },
      ]);
      expect(
        (await store.getTurns('agent', 'old', alice))!.map(t => t.content),
      ).toEqual(['q1', 'a1', 'q2', 'a2', 'q3']);
    });
    itDb(
      'keeps branches, follows the head and moves it on request',
      async () => {
        const { store } = await setup();
        await session(store, 's1');
        const alice = 'user:default/alice';
        await store.appendTurns('agent', 's1', alice, [
          { role: 'user', content: 'q1', id: 'u1', checkpointId: 'c0' },
          { role: 'assistant', content: 'a1', id: 'a1', checkpointId: 'c1' },
        ]);
        await store.appendTurns('agent', 's1', alice, [
          { role: 'user', content: 'q2', id: 'u2', checkpointId: 'c1' },
          { role: 'assistant', content: 'a2', id: 'a2' },
        ]);
        // Edit q2: a sibling of u2.
        await store.appendTurns(
          'agent',
          's1',
          alice,
          [
            { role: 'user', content: 'q2 edited', id: 'u2b' },
            { role: 'assistant', content: 'a2b', id: 'a2b' },
          ],
          { parentId: 'a1' },
        );
        // Regenerate a1: a sibling of a1.
        await store.appendTurns(
          'agent',
          's1',
          alice,
          [{ role: 'assistant', content: 'a1 again', id: 'a1b' }],
          { parentId: 'u1' },
        );
        expect(
          (await store.getTurns('agent', 's1', alice))!.map(t => t.content),
        ).toEqual(['q1', 'a1 again']);
        expect((await store.getLastTurn('agent', 's1', alice))!.turn.id).toBe(
          'a1b',
        );
        const branches = await store.getBranches('agent', 's1', alice);
        expect(branches!.headId).toBe('a1b');
        expect(branches!.turns.map(t => [t.id, t.parentId])).toEqual([
          ['u1', null],
          ['a1', 'u1'],
          ['u2', 'a1'],
          ['a2', 'u2'],
          ['u2b', 'a1'],
          ['a2b', 'u2b'],
          ['a1b', 'u1'],
        ]);
        expect(branches!.turns[0].checkpointId).toBe('c0');
        expect(
          (await store.getTurns('agent', 's1', alice))![0].checkpointId,
        ).toBeUndefined();

        expect(await store.setHead('agent', 's1', alice, 'a2')).toBe(true);
        expect(
          (await store.getTurns('agent', 's1', alice))!.map(t => t.content),
        ).toEqual(['q1', 'a1', 'q2', 'a2']);
        expect(await store.setHead('agent', 's1', alice, 'nope')).toBe(false);
        expect(
          await store.setHead('agent', 's1', 'user:default/bob', 'a1'),
        ).toBe(false);
        await expect(
          store.appendTurns(
            'agent',
            's1',
            alice,
            [{ role: 'user', content: 'x' }],
            { parentId: 'nope' },
          ),
        ).rejects.toThrow(/not part of session/);
        // A new start of the conversation, which keeps its title.
        await store.appendTurns(
          'agent',
          's1',
          alice,
          [{ role: 'user', content: 'other start', id: 'u0' }],
          { parentId: null },
        );
        expect(
          (await store.getTurns('agent', 's1', alice))!.map(t => t.content),
        ).toEqual(['other start']);
        const [summary] = await store.getRecentConversations('agent', alice);
        expect(summary.title).toBe('q1');
        expect(
          await store.updateTurn('agent', 's1', alice, 1, {
            role: 'assistant',
            content: 'a1',
            checkpointId: 'c9',
          }),
        ).toBe(true);
        expect(
          (await store.getBranches('agent', 's1', alice))!.turns[1]
            .checkpointId,
        ).toBe('c9');
      },
    );

    itDb('reads turns back in stored order with invocations', async () => {
      const { store } = await setup();
      await session(store, 's1');
      await store.appendTurns('agent', 's1', 'user:default/alice', [
        { role: 'user', content: 'q1' },
        {
          role: 'assistant',
          content: 'a1',
          toolInvocations: [
            { id: 't1', name: 'tool', input: '{}', output: 'ok' },
          ],
        },
      ]);
      await store.appendTurns('agent', 's1', 'user:default/alice', [
        { role: 'user', content: 'q2' },
        { role: 'assistant', content: 'a2 partial', interrupted: true },
      ]);

      const turns = await store.getTurns('agent', 's1', 'user:default/alice');
      expect(turns!.map(t => t.content)).toEqual([
        'q1',
        'a1',
        'q2',
        'a2 partial',
      ]);
      expect(turns![1].toolInvocations).toEqual([
        { id: 't1', name: 'tool', input: '{}', output: 'ok' },
      ]);
      expect(turns![1].interrupted).toBeUndefined();
      expect(turns![3].interrupted).toBe(true);
      // Turns stored without parts read as their invocations, then the text.
      expect(turns![1].parts).toEqual([
        {
          type: 'tool-call',
          id: 't1',
          name: 'tool',
          input: '{}',
          output: 'ok',
        },
        { type: 'text', text: 'a1' },
      ]);
      expect(turns![0].parts).toBeUndefined();
    });

    itDb('stores and reads back the ordered parts of a turn', async () => {
      const { store } = await setup();
      await session(store, 's1');
      const parts = [
        { type: 'reasoning' as const, text: 'thinking' },
        { type: 'text' as const, text: 'Looking.' },
        { type: 'tool-call' as const, id: 't1', name: 'x', input: '{}' },
        { type: 'text' as const, text: 'Done.' },
      ];
      await store.appendTurns('agent', 's1', 'user:default/alice', [
        { role: 'user', content: 'q' },
        {
          role: 'assistant',
          content: 'Looking.\n\nDone.',
          toolInvocations: [{ id: 't1', name: 'x', input: '{}' }],
          parts,
        },
      ]);
      const turns = await store.getTurns('agent', 's1', 'user:default/alice');
      expect(turns![1].parts).toEqual(parts);
      expect(turns![1].content).toBe('Looking.\n\nDone.');
    });

    itDb(
      'does not disclose turns to another principal or for an unknown id',
      async () => {
        const { store } = await setup();
        await session(store, 's1');
        await store.appendTurns('agent', 's1', 'user:default/alice', [
          { role: 'user', content: 'secret' },
        ]);
        expect(
          await store.getTurns('agent', 's1', 'user:default/bob'),
        ).toBeUndefined();
        expect(
          await store.getTurns('agent', 'nope', 'user:default/alice'),
        ).toBeUndefined();
        await expect(
          store.appendTurns('agent', 's1', 'user:default/bob', [
            { role: 'user', content: 'x' },
          ]),
        ).rejects.toThrow();
      },
    );

    itDb('titles once from the first prompt and keeps the title', async () => {
      const { store } = await setup();
      await session(store, 's1');
      await store.appendTurns('agent', 's1', 'user:default/alice', [
        { role: 'user', content: 'first\n prompt' },
        { role: 'assistant', content: 'a' },
      ]);
      await store.appendTurns('agent', 's1', 'user:default/alice', [
        { role: 'user', content: 'second prompt' },
        { role: 'assistant', content: 'b' },
      ]);
      const [summary] = await store.getRecentConversations(
        'agent',
        'user:default/alice',
      );
      expect(summary.title).toBe('first prompt');
    });

    itDb(
      'lists newest first, scoped to principal and agent, without empty sessions',
      async () => {
        const { store, knex } = await setup();
        await session(store, 'old');
        await session(store, 'new');
        await session(store, 'bobs', 'user:default/bob');
        await session(store, 'other-agent', 'user:default/alice', 'other');
        await session(store, 'untouched');
        for (const [id, principal, agent] of [
          ['old', 'user:default/alice', 'agent'],
          ['new', 'user:default/alice', 'agent'],
          ['bobs', 'user:default/bob', 'agent'],
          ['other-agent', 'user:default/alice', 'other'],
        ]) {
          await store.appendTurns(agent, id, principal, [
            { role: 'user', content: `prompt ${id}` },
          ]);
        }
        await knex('chat_sessions')
          .where({ session_id: 'old' })
          .update({ last_activity: new Date('2020-01-01T00:00:00Z') });

        const list = await store.getRecentConversations(
          'agent',
          'user:default/alice',
        );
        expect(list.map(c => c.sessionId)).toEqual(['new', 'old']);
        expect(list[0]).toEqual({
          sessionId: 'new',
          title: 'prompt new',
          lastActivity: expect.any(String),
          ended: undefined,
          pinned: false,
        });
        expect(
          await store.getRecentConversations('agent', 'user:default/nobody'),
        ).toEqual([]);
      },
    );

    itDb(
      'renames, pins first and deletes with messages, only for the owner',
      async () => {
        const { store, knex } = await setup();
        const alice = 'user:default/alice';
        for (const id of ['a', 'b', 'c']) {
          await session(store, id);
          await store.appendTurns('agent', id, alice, [
            { role: 'user', content: `prompt ${id}` },
          ]);
        }
        // Control the timestamps: 'a' is oldest, 'b' and 'c' tie exactly, so
        // the stable tie-breaker (newest id first) decides their order.
        await knex('chat_sessions')
          .where({ session_id: 'a' })
          .update({ last_activity: new Date('2020-01-01T00:00:00Z') });
        await knex('chat_sessions')
          .whereIn('session_id', ['b', 'c'])
          .update({
            created: new Date('2021-01-01T00:00:00Z'),
            last_activity: new Date('2021-01-01T00:00:00Z'),
          });
        expect(await store.setPinned('agent', 'a', alice, true)).toBe(true);
        expect(await store.renameSession('agent', 'b', alice, 'Renamed')).toBe(
          true,
        );
        const list = await store.getRecentConversations('agent', alice);
        expect(list.map(c => [c.sessionId, c.pinned])).toEqual([
          ['a', true],
          ['c', false],
          ['b', false],
        ]);
        expect(list.find(c => c.sessionId === 'b')!.title).toBe('Renamed');
        await store.setPinned('agent', 'a', alice, false);
        expect(
          (await store.getRecentConversations('agent', alice))[2].sessionId,
        ).toBe('a');

        const bob = 'user:default/bob';
        expect(await store.renameSession('agent', 'b', bob, 'x')).toBe(false);
        expect(await store.setPinned('agent', 'b', bob, true)).toBe(false);
        expect(await store.deleteSession('agent', 'b', bob)).toBe(false);
        expect(await store.deleteSession('other', 'b', alice)).toBe(false);
        expect(await store.getTurns('agent', 'b', alice)).toHaveLength(1);

        expect(await store.deleteSession('agent', 'b', alice)).toBe(true);
        expect(await store.getTurns('agent', 'b', alice)).toBeUndefined();
        expect(
          await knex('chat_session_messages').where({ session_id: 'b' }),
        ).toEqual([]);
        expect(await store.deleteSession('agent', 'b', alice)).toBe(false);
      },
    );
    itDb('advances activity when a conversation continues', async () => {
      const { store, knex } = await setup();
      await session(store, 'a');
      await session(store, 'b');
      await store.appendTurns('agent', 'a', 'user:default/alice', [
        { role: 'user', content: 'a' },
      ]);
      await store.appendTurns('agent', 'b', 'user:default/alice', [
        { role: 'user', content: 'b' },
      ]);
      await knex('chat_sessions').update({
        last_activity: new Date('2020-01-01T00:00:00Z'),
      });
      await store.appendTurns('agent', 'a', 'user:default/alice', [
        { role: 'user', content: 'again' },
      ]);
      const list = await store.getRecentConversations(
        'agent',
        'user:default/alice',
      );
      expect(list.map(c => c.sessionId)).toEqual(['a', 'b']);
    });

    itDb('bounds the list and keeps ended conversations readable', async () => {
      const { store } = await setup();
      for (let i = 0; i < MAX_RECENT_CONVERSATIONS + 5; i++) {
        await session(store, `s${i}`);
        await store.appendTurns('agent', `s${i}`, 'user:default/alice', [
          { role: 'user', content: `p${i}` },
        ]);
      }
      expect(
        await store.getRecentConversations(
          'agent',
          'user:default/alice',
          10_000,
        ),
      ).toHaveLength(MAX_RECENT_CONVERSATIONS);
      expect(
        await store.getRecentConversations('agent', 'user:default/alice', 3),
      ).toHaveLength(3);

      await store.endSession(
        'agent',
        `s${MAX_RECENT_CONVERSATIONS + 4}`,
        'user:default/alice',
      );
      expect(
        await store.getTurns(
          'agent',
          `s${MAX_RECENT_CONVERSATIONS + 4}`,
          'user:default/alice',
        ),
      ).toHaveLength(1);
      const all = await store.getRecentConversations(
        'agent',
        'user:default/alice',
        50,
      );
      expect(
        all.find(c => c.sessionId === `s${MAX_RECENT_CONVERSATIONS + 4}`)
          ?.ended,
      ).toEqual(expect.any(String));
    });
  },
);
