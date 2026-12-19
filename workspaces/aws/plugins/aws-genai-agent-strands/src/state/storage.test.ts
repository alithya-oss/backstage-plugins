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

import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  Agent,
  BeforeToolCallEvent,
  FileStorage,
  InterruptResponseContent,
  Message,
  Model,
  SessionManager,
  tool,
  type BaseModelConfig,
  type ModelStreamEvent,
  type SnapshotStorage,
} from '@strands-agents/sdk';
import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { z } from 'zod';
import { StrandsAgentType } from '../StrandsAgentType';
import { createSessionManager } from '.';
import { createSessionManagerStorage } from './storage';

const s3Objects = new Map<string, string>();

// An in-memory bucket behind the SDK's S3 client, so no network is used.
jest.mock('@aws-sdk/client-s3', () => {
  const actual = jest.requireActual('@aws-sdk/client-s3');
  class FakeS3Client {
    async send(command: any) {
      const input = command.input;
      switch (command.constructor.name) {
        case 'PutObjectCommand':
          s3Objects.set(input.Key, String(input.Body));
          return {};
        case 'GetObjectCommand': {
          const body = s3Objects.get(input.Key);
          if (body === undefined) {
            throw Object.assign(new Error('missing'), { name: 'NoSuchKey' });
          }
          return { Body: { transformToString: async () => body } };
        }
        case 'ListObjectsV2Command':
          return {
            Contents: [...s3Objects.keys()]
              .filter(key => key.startsWith(input.Prefix))
              .filter(key => !input.StartAfter || key > input.StartAfter)
              .sort()
              .map(Key => ({ Key })),
          };
        case 'DeleteObjectsCommand':
          input.Delete.Objects.forEach((o: any) => s3Objects.delete(o.Key));
          return {};
        default:
          throw new Error(`Unexpected command ${command.constructor.name}`);
      }
    }
  }
  return { ...actual, S3Client: FakeS3Client };
});

class ScriptedModel extends Model<BaseModelConfig> {
  updateConfig(): void {}
  getConfig(): BaseModelConfig {
    return { modelId: 'scripted' };
  }
  async *stream(messages: Message[]): AsyncGenerator<ModelStreamEvent> {
    const asksForTool = messages.some(m =>
      m.content.some(b => b.type === 'textBlock' && b.text === 'use tool'),
    );
    const hasResult = messages.some(m =>
      m.content.some(b => b.type === 'toolResultBlock'),
    );
    yield { type: 'modelMessageStartEvent', role: 'assistant' };
    if (asksForTool && !hasResult) {
      yield {
        type: 'modelContentBlockStartEvent',
        start: { type: 'toolUseStart', name: 'echo', toolUseId: 't1' },
      };
      yield {
        type: 'modelContentBlockDeltaEvent',
        delta: { type: 'toolUseInputDelta', input: '{"q":"x"}' },
      };
      yield { type: 'modelContentBlockStopEvent' };
      yield { type: 'modelMessageStopEvent', stopReason: 'toolUse' };
      return;
    }
    yield { type: 'modelContentBlockStartEvent' };
    yield {
      type: 'modelContentBlockDeltaEvent',
      delta: { type: 'textDelta', text: `seen ${messages.length}` },
    };
    yield { type: 'modelContentBlockStopEvent' };
    yield { type: 'modelMessageStopEvent', stopReason: 'endTurn' };
  }
}

const text = (message: Message) =>
  message.content.map(b => (b.type === 'textBlock' ? b.text : '')).join('');

const echo = tool({
  name: 'echo',
  description: 'Echoes',
  inputSchema: z.object({ q: z.string() }),
  callback: ({ q }) => q,
});

const pause = (agent: Agent) =>
  agent.addHook(BeforeToolCallEvent, event => {
    event.interrupt({ name: 'approval', reason: { tool: 'echo' } });
  });

describe('createSessionManagerStorage', () => {
  it('builds the S3 and file storages from the configuration', () => {
    expect(
      createSessionManagerStorage({ type: 'file', directory: '/tmp/x' }),
    ).toBeInstanceOf(FileStorage);
    expect(
      createSessionManagerStorage({
        type: 's3',
        bucket: 'b',
        region: 'eu-west-1',
      }),
    ).toEqual(expect.objectContaining({ saveSnapshot: expect.any(Function) }));
    expect(() =>
      createSessionManagerStorage({
        type: 's3',
        bucket: 'b',
        profile: 'dev',
      }),
    ).not.toThrow();
  });
});

describe('S3 session manager state', () => {
  const storage = () =>
    createSessionManagerStorage({
      type: 's3',
      bucket: 'b',
      prefix: 'p',
      region: 'eu-west-1',
    });

  const build = (
    sessionId: string,
    extra: Partial<ConstructorParameters<typeof Agent>[0]> = {},
  ) =>
    new Agent({
      id: 'support',
      model: new ScriptedModel(),
      printer: false,
      sessionManager: createSessionManager(storage(), sessionId),
      ...extra,
    });

  beforeEach(() => s3Objects.clear());

  it('restores a conversation in a new storage instance, per session, under the prefix', async () => {
    const turn = async (sessionId: string) =>
      text((await build(sessionId).invoke('hi')).lastMessage);

    expect(await turn('s1')).toBe('seen 1');
    expect(await turn('s1')).toBe('seen 3');
    expect(await turn('s2')).toBe('seen 1');
    expect([...s3Objects.keys()].every(key => key.startsWith('p/'))).toBe(true);
  });

  it('keeps a pending interrupt across a restart and resumes from it', async () => {
    const first = build('s1', { tools: [echo] });
    pause(first);
    const paused = await first.invoke('use tool');
    expect(paused.stopReason).toBe('interrupt');

    const restarted = build('s1', { tools: [echo] });
    pause(restarted);
    const resumed = await restarted.invoke([
      new InterruptResponseContent({
        interruptId: paused.interrupts![0].id,
        response: 'approved',
      }),
    ]);
    expect(resumed.stopReason).toBe('endTurn');
  });

  it('lists immutable snapshots in order and restores an earlier one', async () => {
    const sessionManager = new SessionManager({
      sessionId: 's1',
      storage: { snapshot: storage() },
      saveLatestOn: 'message',
      snapshotTrigger: () => true,
    });
    const agent = new Agent({
      id: 'support',
      model: new ScriptedModel(),
      printer: false,
      sessionManager,
    });
    await agent.invoke('one');
    await agent.invoke('two');

    const ids = await sessionManager.listSnapshotIds({ target: agent });
    expect(ids).toHaveLength(2);
    expect([...ids].sort()).toEqual(ids);

    await sessionManager.restoreSnapshot({ target: agent, snapshotId: ids[0] });
    expect(agent.messages).toHaveLength(2);
    expect(await sessionManager.listSnapshotIds({ target: agent })).toEqual(
      ids,
    );
  });
});

describe('file session manager state', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'strands-state-'));
  });

  afterEach(() => rm(directory, { recursive: true, force: true }));

  // The SDK file storage loads `fs` with dynamic imports, which Jest cannot
  // run, so the scenarios run in a Node process over the real storage.
  it('restores, pauses across a restart and branches', async () => {
    const { stdout } = await promisify(execFile)(process.execPath, [
      join(__dirname, '__fixtures__', 'fileScenario.mjs'),
      directory,
    ]);

    expect(JSON.parse(stdout)).toEqual({
      turns: ['seen 1', 'seen 3', 'seen 1'],
      pausedStopReason: 'interrupt',
      resumedStopReason: 'endTurn',
      snapshotIds: 2,
      sorted: true,
      messagesAfterRestore: 2,
      idsAfterRestore: 2,
    });
  });
});

describe('StrandsAgentType.fromConfig', () => {
  it('gives each agent the state backend it selects', async () => {
    const database = {} as SnapshotStorage;
    const create = (name: string, state: object) =>
      StrandsAgentType.fromConfig(
        {
          name,
          description: '',
          prompt: '',
          type: 'strands',
          tools: [],
          actions: [],
          peerAgents: [],
          config: new ConfigReader({
            strands: {
              model: {
                provider: 'bedrock',
                bedrock: { region: 'us-east-1', modelId: 'm' },
              },
              state,
            },
          }),
        },
        {
          logger: mockServices.logger.mock(),
          actions: {} as any,
          tools: [],
          snapshotStorage: database,
        },
      );
    const storageOf = (agent: StrandsAgentType) =>
      (agent as any).options.snapshotStorage;

    const byDefault = await create('plain', { type: 'database' });
    const onS3 = await create('remote', {
      type: 'session-manager',
      sessionManager: { storage: 's3', s3: { bucket: 'b' } },
    });
    const onDisk = await create('local', {
      type: 'session-manager',
      sessionManager: { storage: 'file', file: { directory: '/tmp/x' } },
    });

    expect(storageOf(byDefault)).toBe(database);
    expect(storageOf(onS3)).not.toBe(database);
    expect(storageOf(onDisk)).toBeInstanceOf(FileStorage);
    await expect(
      create('Not Valid', {
        type: 'session-manager',
        sessionManager: { storage: 'file', file: { directory: '/tmp/x' } },
      }),
    ).rejects.toThrow(/Agent 'Not Valid'.*lowercase/);
  });
});
