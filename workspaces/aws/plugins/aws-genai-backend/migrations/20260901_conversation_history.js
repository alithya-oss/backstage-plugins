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
  await knex.schema.alterTable('chat_sessions', table => {
    table.string('title');
  });

  await knex.schema.createTable('chat_session_messages', table => {
    table
      .string('session_id')
      .notNullable()
      .references('session_id')
      .inTable('chat_sessions')
      .onDelete('CASCADE');
    table.integer('sequence').notNullable();
    table.string('role').notNullable();
    table.text('content').notNullable();
    table.text('tool_invocations');
    table.boolean('interrupted').notNullable().defaultTo(false);
    table.timestamp('created').notNullable().defaultTo(knex.fn.now());

    table.primary(['session_id', 'sequence']);
  });

  await knex.schema.alterTable('chat_sessions', table => {
    table.index(
      ['principal', 'agent', 'last_activity'],
      'chat_sessions_recent_idx',
    );
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('chat_sessions', table => {
    table.dropIndex(
      ['principal', 'agent', 'last_activity'],
      'chat_sessions_recent_idx',
    );
  });
  await knex.schema.dropTable('chat_session_messages');
  await knex.schema.alterTable('chat_sessions', table => {
    table.dropColumn('title');
  });
};
