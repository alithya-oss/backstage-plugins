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
import type { LoggerService } from '@backstage/backend-plugin-api';
import type {
  ChatEvent,
  ConversationTurn,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import type { Agent } from '../../agent/Agent';
import type { SessionStore } from '../../database';
import { withFollowUps } from '../followUps';
import { onSettled } from '../limits';
import { recordTurns } from '../recordTurns';
import type { RunPlan, RunPlanner } from './RunPlanner';

/**
 * Ends a run: stores its turns when the conversation is kept, then adds the
 * follow-ups the caller asked for, and frees the conversation once the stream
 * settles.
 */
export function finishRun(options: {
  stream: ReadableStream<ChatEvent>;
  plan: RunPlan;
  /** The run continues after approval answers instead of taking a message. */
  resuming: boolean;
  /** Only an authenticated end user's conversations are kept. */
  storesTurns: boolean;
  agent: Agent;
  agentName: string;
  sessionId: string;
  principal: string;
  messageIds?: { user?: string; assistant?: string };
  suggestions?: boolean;
  signal?: AbortSignal;
  logger: LoggerService;
  sessionStore: SessionStore;
  checkpoints: Pick<RunPlanner, 'latestCheckpoint' | 'updateStoredTurn'>;
  maxReasoningChars: number;
  release: () => void;
}): ReadableStream<ChatEvent> {
  const { plan, resuming, agent, agentName, sessionId, principal } = options;
  const { branch, prompt, continueFrom, startCheckpoint } = plan;
  const { messageIds, logger, checkpoints } = options;
  // Follow-ups come after the turns are stored, so waiting for them never
  // delays the record and a client that leaves meanwhile loses only them.
  const withSuggestions = (recorded: ReadableStream<ChatEvent>) =>
    options.suggestions && !resuming && agent.hasFollowUps()
      ? withFollowUps(recorded, {
          generate: (reply, followUp) =>
            agent.suggestFollowUps({ userMessage: prompt, reply }, followUp),
          logger,
          signal: options.signal,
        })
      : recorded;
  if (!options.storesTurns || (resuming && !continueFrom)) {
    return onSettled(withSuggestions(options.stream), options.release);
  }
  const store = async (turns: ConversationTurn[]) => {
    // Where the run ended, so the conversation can go on from here after
    // another branch ran.
    const checkpointId = await checkpoints.latestCheckpoint(agent, sessionId);
    if (continueFrom) {
      await checkpoints.updateStoredTurn(
        agentName,
        sessionId,
        principal,
        continueFrom.sequence,
        { ...turns[0], ...(checkpointId && { checkpointId }) },
      );
      return;
    }
    const [user, assistant] = turns;
    const stored: ConversationTurn[] = [
      {
        ...assistant,
        ...(messageIds?.assistant && { id: messageIds.assistant }),
        ...(checkpointId && { checkpointId }),
      },
    ];
    if (branch?.storesPrompt !== false) {
      stored.unshift({
        ...user,
        ...(messageIds?.user && { id: messageIds.user }),
        ...(startCheckpoint && { checkpointId: startCheckpoint }),
      });
    }
    const parentId = branch?.parentId;
    await (parentId === undefined
      ? options.sessionStore.appendTurns(
          agentName,
          sessionId,
          principal,
          stored,
        )
      : options.sessionStore.appendTurns(
          agentName,
          sessionId,
          principal,
          stored,
          { parentId },
        ));
  };
  return onSettled(
    withSuggestions(
      recordTurns(
        options.stream,
        prompt,
        store,
        error =>
          logger.error(
            `Failed to store turns of session ${sessionId}: ${error}`,
          ),
        {
          maxReasoningChars: options.maxReasoningChars,
          continueFrom: continueFrom?.turn,
        },
      ),
    ),
    options.release,
  );
}
