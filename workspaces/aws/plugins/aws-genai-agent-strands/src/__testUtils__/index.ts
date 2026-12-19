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

import { resolvePackagePath } from '@backstage/backend-plugin-api';
import { TestDatabases } from '@backstage/backend-test-utils';
import type { SnapshotStorage } from '@strands-agents/sdk';
import type { Knex } from 'knex';

const migrationsDir = resolvePackagePath(
  '@alithya-oss/backstage-plugins-aws-genai-agent-strands',
  'migrations',
);

// Created when a test file loads, where the teardown hook may be registered.
const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

/**
 * An empty SQLite database with the package migrations applied.
 *
 * @internal
 */
export async function createMigratedDatabase(): Promise<Knex> {
  const knex = await databases.init('SQLITE_3');
  await knex.migrate.latest({
    directory: migrationsDir,
    tableName: 'knex_migrations_strands',
  });
  return knex;
}

/**
 * A snapshot storage that keeps everything in memory.
 *
 * @internal
 */
export function memorySnapshotStorage(): SnapshotStorage {
  const snapshots = new Map<string, any>();
  const key = (l: any, id: string) =>
    [l.sessionId, l.scope, l.scopeId, id].join('/');
  return {
    async saveSnapshot({ location, snapshotId, isLatest, snapshot }) {
      snapshots.set(key(location, isLatest ? 'latest' : snapshotId), snapshot);
    },
    async loadSnapshot({ location, snapshotId }) {
      return snapshots.get(key(location, snapshotId ?? 'latest')) ?? null;
    },
    async listSnapshotIds({ location }) {
      const prefix = key(location, '');
      return [...snapshots.keys()]
        .filter(k => k.startsWith(prefix) && k !== `${prefix}latest`)
        .map(k => k.slice(prefix.length))
        .sort();
    },
    async deleteSession() {},
    async loadManifest() {
      return { schemaVersion: '1.0', updatedAt: new Date().toISOString() };
    },
    async saveManifest() {},
  };
}
