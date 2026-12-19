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
import { AgentPendingApproval } from '@alithya-oss/backstage-plugins-aws-genai-node';
import { approvalReasonOf } from '../approval';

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
    // Every run also leaves an immutable snapshot: its id is a checkpoint a
    // later run can branch from.
    snapshotTrigger: () => true,
  });
}

/** Where the snapshots of an agent's session are kept. */
function locationOf(sessionId: string, agentName: string) {
  return { sessionId, scope: 'agent' as const, scopeId: agentName };
}

/**
 * The id of a checkpoint of a session: the last immutable snapshot, or the
 * first one, which is the empty conversation before any message.
 *
 * @internal
 */
export async function getCheckpointId(
  storage: SnapshotStorage,
  sessionId: string,
  agentName: string,
  position: 'latest' | 'first',
): Promise<string | undefined> {
  const ids = await storage.listSnapshotIds({
    location: locationOf(sessionId, agentName),
    ...(position === 'first' && { limit: 1 }),
  });
  return position === 'first' ? ids[0] : ids[ids.length - 1];
}

/** @internal */
export async function hasCheckpoint(
  storage: SnapshotStorage,
  sessionId: string,
  agentName: string,
  checkpointId: string,
): Promise<boolean> {
  // `latest` is a pointer, not a checkpoint.
  if (checkpointId === 'latest') {
    return false;
  }
  const snapshot = await storage.loadSnapshot({
    location: locationOf(sessionId, agentName),
    snapshotId: checkpointId,
  });
  return snapshot?.data !== undefined;
}

/**
 * The approvals the latest snapshot of a session waits for. Reads the stored
 * state only: no agent is built and no model is called.
 *
 * @internal
 */
export async function readPendingApprovals(
  storage: SnapshotStorage,
  sessionId: string,
  agentName: string,
): Promise<AgentPendingApproval[]> {
  const snapshot = await storage.loadSnapshot({
    location: locationOf(sessionId, agentName),
  });
  const state = snapshot?.data?.interrupts as
    | {
        activated?: boolean;
        interrupts?: Record<
          string,
          { id: string; name: string; reason?: unknown; response?: unknown }
        >;
      }
    | null
    | undefined;
  if (!state?.activated) {
    return [];
  }
  return Object.values(state.interrupts ?? {}).flatMap(interrupt => {
    const reason = approvalReasonOf(interrupt);
    return reason && interrupt.response === undefined
      ? [
          {
            approvalId: interrupt.id,
            toolCallId: reason.toolCallId,
            name: reason.name,
            action: reason.action,
            input: JSON.stringify(reason.input ?? {}),
            expiresAt: reason.expiresAt,
          },
        ]
      : [];
  });
}
