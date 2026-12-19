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

import { SessionManager, type SnapshotStorage } from '@strands-agents/sdk';

export {
  DatabaseSnapshotStorage,
  SNAPSHOTS_TABLE,
} from './DatabaseSnapshotStorage';
export { assertStateCapabilities, STATE_CAPABILITIES } from './capabilities';
export { createSessionManagerStorage } from './storage';

/**
 * Keeps the system prompt out of stored snapshots. The prompt of a run holds
 * the run context, which is never stored, and a stored prompt would override
 * the configured one when a session is restored.
 */
function withoutSystemPrompt(storage: SnapshotStorage): SnapshotStorage {
  return {
    saveSnapshot: ({ snapshot, ...rest }) => {
      const { systemPrompt: _dropped, ...data } = snapshot.data as any;
      return storage.saveSnapshot({
        ...rest,
        snapshot: { ...snapshot, data },
      });
    },
    loadSnapshot: params => storage.loadSnapshot(params),
    listSnapshotIds: params => storage.listSnapshotIds(params),
    deleteSession: params => storage.deleteSession(params),
    loadManifest: params => storage.loadManifest(params),
    saveManifest: params => storage.saveManifest(params),
  };
}

/**
 * The session manager of one run: the Backstage session id is the SDK session
 * id, and state is saved after every message so a pause survives a restart.
 *
 * @internal
 */
export function createSessionManager(
  storage: SnapshotStorage,
  sessionId: string,
): SessionManager {
  return new SessionManager({
    sessionId,
    storage: { snapshot: withoutSystemPrompt(storage) },
    saveLatestOn: 'message',
  });
}
