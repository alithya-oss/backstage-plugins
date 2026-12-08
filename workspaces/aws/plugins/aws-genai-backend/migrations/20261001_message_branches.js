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
exports.up = async function up(knex) {
  await knex.schema.alterTable('chat_session_messages', table => {
    table
      .string('message_id')
      .nullable()
      .comment('Identifies the turn within its session');
    table
      .string('parent_id')
      .nullable()
      .comment('The turn this one follows; null for a first turn');
    table
      .string('checkpoint_id')
      .nullable()
      .comment('Agent checkpoint the turn starts or ends at');
  });
  await knex.schema.alterTable('chat_sessions', table => {
    table
      .string('head_message_id')
      .nullable()
      .comment('Last turn of the branch the conversation is on');
  });
  // The stored turns become one linear branch, in their order.
  const rows = await knex('chat_session_messages')
    .select('session_id', 'sequence')
    .orderBy([
      { column: 'session_id', order: 'asc' },
      { column: 'sequence', order: 'asc' },
    ]);
  const heads = new Map();
  for (const row of rows) {
    const id = `${row.session_id}:${row.sequence}`;
    await knex('chat_session_messages')
      .where({ session_id: row.session_id, sequence: row.sequence })
      .update({
        message_id: id,
        parent_id: heads.get(row.session_id) ?? null,
      });
    heads.set(row.session_id, id);
  }
  for (const [sessionId, headId] of heads) {
    await knex('chat_sessions')
      .where({ session_id: sessionId })
      .update({ head_message_id: headId });
  }
  await knex.schema.alterTable('chat_session_messages', table => {
    table.unique(['session_id', 'message_id'], {
      indexName: 'chat_session_messages_id_idx',
    });
  });
};
exports.down = async function down(knex) {
  await knex.schema.alterTable('chat_session_messages', table => {
    table.dropUnique(
      ['session_id', 'message_id'],
      'chat_session_messages_id_idx',
    );
  });
  await knex.schema.alterTable('chat_session_messages', table => {
    table.dropColumn('message_id');
    table.dropColumn('parent_id');
    table.dropColumn('checkpoint_id');
  });
  await knex.schema.alterTable('chat_sessions', table => {
    table.dropColumn('head_message_id');
  });
};
