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
  Agent,
  Message,
  Model,
  SessionManager,
  TextBlock,
  type BaseModelConfig,
  type ModelStreamEvent,
} from '@strands-agents/sdk';
import { createMigratedDatabase } from '../__testUtils__';
import { DatabaseSnapshotStorage } from './DatabaseSnapshotStorage';

const location = (sessionId: string, scopeId = 'agent1') => ({
  sessionId,
  scope: 'agent' as const,
  scopeId,
});

const snapshot = (text: string) =>
  ({
    scope: 'agent',
    schemaVersion: '1.0',
    createdAt: new Date().toISOString(),
    data: { messages: [{ text }], state: {}, systemPrompt: undefined },
    appData: {},
  } as any);

class EchoModel extends Model<BaseModelConfig> {
  updateConfig(): void {}
  getConfig(): BaseModelConfig {
    return { modelId: 'echo' };
  }
  async *stream(messages: Message[]): AsyncGenerator<ModelStreamEvent> {
    yield { type: 'modelMessageStartEvent', role: 'assistant' };
    yield { type: 'modelContentBlockStartEvent' };
    yield {
      type: 'modelContentBlockDeltaEvent',
      delta: { type: 'textDelta', text: `seen ${messages.length}` },
    };
    yield { type: 'modelContentBlockStopEvent' };
    yield { type: 'modelMessageStopEvent', stopReason: 'endTurn' };
  }
}

describe('DatabaseSnapshotStorage', () => {
  it('keeps sessions isolated and lists immutable snapshots in order', async () => {
    const storage = new DatabaseSnapshotStorage(await createMigratedDatabase());

    await storage.saveSnapshot({
      location: location('s1'),
      snapshotId: 'latest',
      isLatest: true,
      snapshot: snapshot('one'),
    });
    await storage.saveSnapshot({
      location: location('s1'),
      snapshotId: '0190-b',
      isLatest: false,
      snapshot: snapshot('b'),
    });
    await storage.saveSnapshot({
      location: location('s1'),
      snapshotId: '0190-a',
      isLatest: false,
      snapshot: snapshot('a'),
    });
    await storage.saveSnapshot({
      location: location('s2'),
      snapshotId: 'latest',
      isLatest: true,
      snapshot: snapshot('two'),
    });

    expect(
      (await storage.loadSnapshot({ location: location('s1') }))?.data,
    ).toMatchObject({ messages: [{ text: 'one' }] });
    expect(
      (await storage.loadSnapshot({ location: location('s2') }))?.data,
    ).toMatchObject({ messages: [{ text: 'two' }] });
    expect(await storage.loadSnapshot({ location: location('s3') })).toBeNull();
    expect(
      await storage.loadSnapshot({
        location: location('s1'),
        snapshotId: '0190-a',
      }),
    ).toMatchObject({ data: { messages: [{ text: 'a' }] } });
    // The latest pointer is not an immutable snapshot, and ids sort.
    expect(await storage.listSnapshotIds({ location: location('s1') })).toEqual(
      ['0190-a', '0190-b'],
    );
    expect(
      await storage.listSnapshotIds({
        location: location('s1'),
        startAfter: '0190-a',
        limit: 1,
      }),
    ).toEqual(['0190-b']);
    expect(await storage.listSnapshotIds({ location: location('s2') })).toEqual(
      [],
    );

    // The latest pointer is overwritten, the manifest defaults then persists.
    await storage.saveSnapshot({
      location: location('s1'),
      snapshotId: 'latest',
      isLatest: true,
      snapshot: snapshot('three'),
    });
    expect(
      (await storage.loadSnapshot({ location: location('s1') }))?.data,
    ).toMatchObject({ messages: [{ text: 'three' }] });
    const manifest = { schemaVersion: '1.0', updatedAt: 'then' };
    expect(
      (await storage.loadManifest({ location: location('s1') })).schemaVersion,
    ).toBe('1.0');
    await storage.saveManifest({ location: location('s1'), manifest });
    expect(await storage.loadManifest({ location: location('s1') })).toEqual(
      manifest,
    );

    await storage.deleteSession({ sessionId: 's1' });
    expect(await storage.loadSnapshot({ location: location('s1') })).toBeNull();
    expect(
      await storage.loadSnapshot({ location: location('s2') }),
    ).not.toBeNull();
  });

  it('restores a conversation through a new storage instance and session manager', async () => {
    const db = await createMigratedDatabase();
    const turn = async (sessionId: string) => {
      const agent = new Agent({
        id: 'support',
        model: new EchoModel(),
        printer: false,
        sessionManager: new SessionManager({
          sessionId,
          storage: { snapshot: new DatabaseSnapshotStorage(db) },
          saveLatestOn: 'message',
        }),
      });
      const result = await agent.invoke(new TextBlock('hi').text);
      return result.lastMessage.content
        .map(b => (b.type === 'textBlock' ? b.text : ''))
        .join('');
    };

    expect(await turn('s1')).toBe('seen 1');
    // A new storage and agent: the first turn (user + assistant) is restored.
    expect(await turn('s1')).toBe('seen 3');
    // Another session starts empty.
    expect(await turn('s2')).toBe('seen 1');
  });
});
