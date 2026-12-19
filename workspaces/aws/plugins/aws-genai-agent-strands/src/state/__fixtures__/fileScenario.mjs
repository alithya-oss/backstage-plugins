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

// Runs the session manager scenarios over the SDK file storage in a plain
// Node process. The SDK file storage loads `fs` with dynamic imports, which
// Jest cannot run without `--experimental-vm-modules`.
//
// Usage: node fileScenario.mjs <directory>. Prints the results as JSON.
import {
  Agent,
  BeforeToolCallEvent,
  FileStorage,
  InterruptResponseContent,
  Model,
  SessionManager,
  tool,
} from '@strands-agents/sdk';
import { z } from 'zod';

class ScriptedModel extends Model {
  calls = 0;
  updateConfig() {}
  getConfig() {
    return { modelId: 'scripted' };
  }
  async *stream(messages) {
    this.calls++;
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

const directory = process.argv[2];
const text = message =>
  message.content.map(b => (b.type === 'textBlock' ? b.text : '')).join('');
const echo = tool({
  name: 'echo',
  description: 'Echoes',
  inputSchema: z.object({ q: z.string() }),
  callback: ({ q }) => q,
});
const manager = (sessionId, extra = {}) =>
  new SessionManager({
    sessionId,
    storage: { snapshot: new FileStorage(directory) },
    saveLatestOn: 'message',
    ...extra,
  });
const build = (sessionId, extra = {}, managerExtra = {}) =>
  new Agent({
    id: 'support',
    model: new ScriptedModel(),
    printer: false,
    sessionManager: manager(sessionId, managerExtra),
    ...extra,
  });
const turn = async sessionId =>
  text((await build(sessionId).invoke('hi')).lastMessage);
const pause = agent =>
  agent.addHook(BeforeToolCallEvent, event => {
    event.interrupt({ name: 'approval', reason: { tool: 'echo' } });
  });

const results = {};

results.turns = [await turn('s1'), await turn('s1'), await turn('s2')];

const first = build('s3', { tools: [echo] });
pause(first);
const paused = await first.invoke('use tool');
results.pausedStopReason = paused.stopReason;
// A new agent and storage instance stand for a restarted backend.
const restarted = build('s3', { tools: [echo] });
pause(restarted);
const resumed = await restarted.invoke([
  new InterruptResponseContent({
    interruptId: paused.interrupts[0].id,
    response: 'approved',
  }),
]);
results.resumedStopReason = resumed.stopReason;

const branching = manager('s4', { snapshotTrigger: () => true });
const agent = new Agent({
  id: 'support',
  model: new ScriptedModel(),
  printer: false,
  sessionManager: branching,
});
await agent.invoke('one');
await agent.invoke('two');
const ids = await branching.listSnapshotIds({ target: agent });
results.snapshotIds = ids.length;
results.sorted = [...ids].sort().join() === ids.join();
await branching.restoreSnapshot({ target: agent, snapshotId: ids[0] });
results.messagesAfterRestore = agent.messages.length;
results.idsAfterRestore = (
  await branching.listSnapshotIds({ target: agent })
).length;

process.stdout.write(JSON.stringify(results));
