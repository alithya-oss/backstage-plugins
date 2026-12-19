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

import type { Knex } from 'knex';
import type { SnapshotStorage } from '@strands-agents/sdk';

/** @internal */
export const SNAPSHOTS_TABLE = 'aws_genai_strands_snapshots';

const LATEST = 'latest';
const MANIFEST = 'manifest';

type Location = Parameters<SnapshotStorage['loadManifest']>[0]['location'];
type Snapshot = NonNullable<
  Awaited<ReturnType<SnapshotStorage['loadSnapshot']>>
>;
type Manifest = Awaited<ReturnType<SnapshotStorage['loadManifest']>>;

/**
 * Keeps Strands session snapshots in the plugin database.
 *
 * Every query filters on the session id, so one session never reads another's
 * state. Immutable snapshots are never rewritten; the `latest` pointer is.
 *
 * @internal
 */
export class DatabaseSnapshotStorage implements SnapshotStorage {
  constructor(private readonly db: Knex) {}

  private key(location: Location, snapshotId: string) {
    return {
      session_id: location.sessionId,
      scope: location.scope,
      scope_id: location.scopeId,
      snapshot_id: snapshotId,
    };
  }

  private async write(
    location: Location,
    snapshotId: string,
    kind: 'latest' | 'immutable' | 'manifest',
    payload: unknown,
  ) {
    await this.db(SNAPSHOTS_TABLE)
      .insert({
        ...this.key(location, snapshotId),
        is_latest: kind === 'latest',
        kind,
        payload: JSON.stringify(payload),
      })
      .onConflict(['session_id', 'scope', 'scope_id', 'snapshot_id'])
      .merge(['is_latest', 'payload']);
  }

  private async read<T>(
    location: Location,
    snapshotId: string,
  ): Promise<T | null> {
    const row = await this.db(SNAPSHOTS_TABLE)
      .where(this.key(location, snapshotId))
      .first('payload');
    return row ? (JSON.parse(row.payload) as T) : null;
  }

  async saveSnapshot(params: {
    location: Location;
    snapshotId: string;
    isLatest: boolean;
    snapshot: Snapshot;
  }): Promise<void> {
    await this.write(
      params.location,
      params.isLatest ? LATEST : params.snapshotId,
      params.isLatest ? 'latest' : 'immutable',
      params.snapshot,
    );
  }

  async loadSnapshot(params: {
    location: Location;
    snapshotId?: string;
  }): Promise<Snapshot | null> {
    return this.read<Snapshot>(params.location, params.snapshotId ?? LATEST);
  }

  async listSnapshotIds(params: {
    location: Location;
    limit?: number;
    startAfter?: string;
  }): Promise<string[]> {
    if (params.limit !== undefined && params.limit <= 0) {
      return [];
    }
    const query = this.db(SNAPSHOTS_TABLE)
      .where({
        session_id: params.location.sessionId,
        scope: params.location.scope,
        scope_id: params.location.scopeId,
        kind: 'immutable',
      })
      .orderBy('snapshot_id', 'asc')
      .select('snapshot_id');
    if (params.startAfter) {
      query.andWhere('snapshot_id', '>', params.startAfter);
    }
    if (params.limit !== undefined) {
      query.limit(params.limit);
    }
    return (await query).map(row => row.snapshot_id);
  }

  async deleteSession(params: { sessionId: string }): Promise<void> {
    await this.db(SNAPSHOTS_TABLE)
      .where({ session_id: params.sessionId })
      .delete();
  }

  async loadManifest(params: { location: Location }): Promise<Manifest> {
    return (
      (await this.read<Manifest>(params.location, MANIFEST)) ?? {
        schemaVersion: '1.0',
        updatedAt: new Date().toISOString(),
      }
    );
  }

  async saveManifest(params: {
    location: Location;
    manifest: Manifest;
  }): Promise<void> {
    await this.write(params.location, MANIFEST, 'manifest', params.manifest);
  }
}
