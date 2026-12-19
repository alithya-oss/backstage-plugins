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
  await knex.schema.createTable('aws_genai_strands_snapshots', table => {
    table.string('session_id').notNullable();
    table.string('scope').notNullable();
    table.string('scope_id').notNullable();
    // 'latest' and 'manifest' for the mutable pointers, a UUID v7 otherwise.
    table.string('snapshot_id').notNullable();
    table.boolean('is_latest').notNullable().defaultTo(false);
    table.string('kind').notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.text('payload').notNullable();

    table.primary(
      ['session_id', 'scope', 'scope_id', 'snapshot_id'],
      'aws_genai_strands_snapshots_pk',
    );
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTable('aws_genai_strands_snapshots');
};
