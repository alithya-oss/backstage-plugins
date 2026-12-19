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
  BaseModelConfig,
  Model,
  type Message,
  type ModelStreamEvent,
} from '@strands-agents/sdk';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { StrandsAgentConfig } from './config';
import { StrandsAgentType } from './StrandsAgentType';
import { memorySnapshotStorage } from './__testUtils__';

/** Answers with the user messages it was shown, so a test sees its history. */
class EchoHistoryModel extends Model<BaseModelConfig> {
  calls = 0;

  updateConfig(): void {}

  getConfig(): BaseModelConfig {
    return { modelId: 'scripted' };
  }

  async *stream(messages: Message[]): AsyncGenerator<ModelStreamEvent> {
    this.calls += 1;
    const seen = messages
      .filter(m => m.role === 'user')
      .map(m =>
        m.content.map(b => (b.type === 'textBlock' ? b.text : '')).join(''),
      )
      .join(' | ');
    yield { type: 'modelMessageStartEvent', role: 'assistant' };
    yield { type: 'modelContentBlockStartEvent' };
    yield {
      type: 'modelContentBlockDeltaEvent',
      delta: { type: 'textDelta', text: `saw: ${seen}` },
    };
    yield { type: 'modelContentBlockStopEvent' };
    yield { type: 'modelMessageStopEvent', stopReason: 'endTurn' };
  }
}

const config: StrandsAgentConfig = {
  model: { provider: 'bedrock', region: 'us-east-1', modelId: 'm1' },
  state: { type: 'database' },
  runtime: { type: 'in-process' },
  approval: { required: [], destructive: 'require', timeoutMinutes: 30 },
  tracing: { enabled: false },
};

async function answer(stream: Promise<ReadableStream<ChatEvent>>) {
  const reader = (await stream).getReader();
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return out;
    }
    if (value.type === 'ChunkEvent') {
      out += value.token;
    }
  }
}

describe('StrandsAgentType branching', () => {
  it('branches from a checkpoint and keeps the original branch addressable', async () => {
    const model = new EchoHistoryModel();
    const agent = new StrandsAgentType({
      name: 'support',
      config,
      model,
      logger: mockServices.logger.mock(),
      actions: {} as any,
      tools: [],
      snapshotStorage: memorySnapshotStorage(),
    });
    const send = (message: string, checkpointId?: string) =>
      answer(
        agent.stream(message, 's1', false, [], [], mockServices.logger.mock(), {
          credentials: mockCredentials.user(),
          ...(checkpointId && { checkpointId }),
        }),
      );

    expect(await agent.getCheckpointId('s1', 'latest')).toBeUndefined();
    expect(await agent.getCheckpointId('s1', 'first')).toBeUndefined();

    expect(await send('one')).toBe('saw: one');
    const afterOne = await agent.getCheckpointId('s1', 'latest');
    expect(await send('two')).toBe('saw: one | two');
    const afterTwo = await agent.getCheckpointId('s1', 'latest');
    const first = await agent.getCheckpointId('s1', 'first');

    expect(new Set([first, afterOne, afterTwo]).size).toBe(3);
    expect(await agent.hasCheckpoint('s1', afterOne!)).toBe(true);

    // Branch from before the second turn.
    expect(await send('three', afterOne)).toBe('saw: one | three');
    // The later turn of the original branch is still there.
    expect(await send('four', afterTwo)).toBe('saw: one | two | four');
    // The first checkpoint is the empty conversation.
    expect(await send('zero', first)).toBe('saw: zero');
    // The latest branch continues from where the last run ended.
    expect(await send('next')).toBe('saw: zero | next');
  });

  it('refuses an unknown checkpoint without calling the model', async () => {
    const model = new EchoHistoryModel();
    const agent = new StrandsAgentType({
      name: 'support',
      config,
      model,
      logger: mockServices.logger.mock(),
      actions: {} as any,
      tools: [],
      snapshotStorage: memorySnapshotStorage(),
    });

    expect(await agent.hasCheckpoint('s1', 'missing')).toBe(false);
    expect(await agent.hasCheckpoint('s1', 'latest')).toBe(false);
    await expect(
      agent.stream('hi', 's1', true, [], [], mockServices.logger.mock(), {
        credentials: mockCredentials.user(),
        checkpointId: 'missing',
      }),
    ).rejects.toThrow(/does not exist/);
    expect(model.calls).toBe(0);
  });
});
