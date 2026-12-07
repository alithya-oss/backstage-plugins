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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import type { AppendMessage, ExternalStoreAdapter } from '@assistant-ui/react';
import type {
  ChatContext,
  ConversationTurn,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef, ChatServiceUnavailableError } from '../../api';
import { convertMessage } from './convertMessage';
import type {
  AssistantThreadError,
  AssistantTurn,
} from './assistantThreadTypes';

/**
 * Reads the text a composer submitted. Only `text` parts carry a prompt.
 */
function textOf(content: AppendMessage['content']): string {
  return content.map(part => (part.type === 'text' ? part.text : '')).join('');
}

/**
 * Builds page turns from a stored conversation, so the sidebar can hand a
 * selected conversation to {@link UseAssistantThreadResult.setConversation}
 * without inventing turn ids.
 */
export function toAssistantTurns(turns: ConversationTurn[]): AssistantTurn[] {
  return turns.map((turn, index) => {
    if (turn.role === 'user') {
      return { id: `stored-${index}`, role: 'user', text: turn.content };
    }
    return {
      id: `stored-${index}`,
      role: 'assistant',
      text: turn.content,
      invocations: turn.toolInvocations?.map(invocation => ({
        id: invocation.id,
        name: invocation.name,
        input: invocation.input,
        output: invocation.output,
        isError: invocation.isError,
      })),
      status: turn.interrupted
        ? { type: 'error', message: 'The run was interrupted.' }
        : { type: 'complete' },
    };
  });
}

/** Options of {@link useAssistantThread}. */
export interface UseAssistantThreadOptions {
  agentName: string;
  /**
   * Tools currently enabled. Read when a run starts, so a toggle applies to
   * the next run and never to one in flight. Omitted means "all configured".
   */
  enabledActions?: string[];
  /** Search indexes currently enabled; omitted means "all configured". */
  enabledSearchIndexes?: string[];
  /** Whether a stored conversation is being fetched. */
  isLoading?: boolean;
  /**
   * Where the conversation was opened from. Read when a run starts and sent
   * with it; omitted sends nothing.
   */
  context?: ChatContext;
}

/** State layer of the assistant page. */
export interface UseAssistantThreadResult {
  /** The adapter to hand to `useExternalStoreRuntime`. */
  adapter: ExternalStoreAdapter<AssistantTurn>;
  turns: AssistantTurn[];
  /** Id of the active conversation, once the backend reported one. */
  sessionId: string | undefined;
  isRunning: boolean;
  /** The failure of the last run, until the next run starts. */
  error: AssistantThreadError | undefined;
  /** Replaces the conversation, aborting any run in flight. */
  setConversation: (turns: AssistantTurn[], sessionId?: string) => void;
  startNewConversation: () => void;
}

/**
 * Holds the page's conversation: the turn list, the active session id, the
 * in-flight `AbortController` and the running flag, and assembles the
 * `ExternalStoreAdapter` over them.
 *
 * The turn list and the session id are mirrored in refs because a run applies
 * stream events from an async loop and must patch the state as it stands, not
 * as a stale closure captured it.
 */
export function useAssistantThread(
  options: UseAssistantThreadOptions,
): UseAssistantThreadResult {
  const { isLoading = false } = options;
  const agentApi = useApi(agentApiRef);

  const [turns, setTurnsState] = useState<AssistantTurn[]>([]);
  const [sessionId, setSessionIdState] = useState<string | undefined>();
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<AssistantThreadError | undefined>();

  const turnsRef = useRef<AssistantTurn[]>([]);
  const sessionIdRef = useRef<string | undefined>(undefined);
  const runRef = useRef<AbortController | null>(null);
  const idRef = useRef(0);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const commit = useCallback((next: AssistantTurn[]) => {
    turnsRef.current = next;
    setTurnsState(next);
  }, []);

  const patchTurn = useCallback(
    (id: string, patch: (turn: AssistantTurn) => AssistantTurn) => {
      commit(
        turnsRef.current.map(turn => (turn.id === id ? patch(turn) : turn)),
      );
    },
    [commit],
  );

  const nextId = useCallback(() => {
    idRef.current += 1;
    return `turn-${idRef.current}`;
  }, []);

  // A closed page must not keep a run alive.
  useEffect(
    () => () => {
      runRef.current?.abort();
      runRef.current = null;
    },
    [],
  );

  const runStream = useCallback(
    async (text: string) => {
      const controller = new AbortController();
      runRef.current = controller;
      setIsRunning(true);
      setError(undefined);

      const assistantId = nextId();
      commit([
        ...turnsRef.current,
        { id: nextId(), role: 'user', text },
        {
          id: assistantId,
          role: 'assistant',
          text: '',
          invocations: [],
          status: { type: 'running' },
        },
      ]);

      // A failure is page state, not assistant content. Text that already
      // arrived is kept and marked interrupted; an empty turn is dropped so no
      // blank assistant bubble is left behind.
      const fail = (failure: AssistantThreadError) => {
        const turn = turnsRef.current.find(t => t.id === assistantId);
        if (turn && !turn.text && !turn.invocations?.length) {
          commit(turnsRef.current.filter(t => t.id !== assistantId));
        } else {
          patchTurn(assistantId, t => ({
            ...t,
            status: { type: 'error', message: failure.message },
          }));
        }
        setError(failure);
      };

      let failed = false;
      try {
        const {
          enabledActions,
          enabledSearchIndexes,
          agentName: agent,
          context,
        } = optionsRef.current;

        for await (const event of agentApi.chatStream(
          {
            userMessage: text,
            sessionId: sessionIdRef.current,
            agentName: agent,
            enabledActions,
            enabledSearchIndexes,
            toolResults: true,
            ...(context && { context }),
          },
          controller.signal,
        )) {
          if (event.type === 'ResponseEvent') {
            sessionIdRef.current = event.sessionId;
            setSessionIdState(event.sessionId);
          } else if (event.type === 'ChunkEvent') {
            patchTurn(assistantId, turn => ({
              ...turn,
              text: turn.text + event.token,
            }));
          } else if (event.type === 'ToolEvent') {
            const id = event.id ?? nextId();
            patchTurn(assistantId, turn => ({
              ...turn,
              invocations: [
                ...(turn.invocations ?? []),
                { id, name: event.name, input: event.input },
              ],
            }));
          } else if (event.type === 'ToolResultEvent') {
            // Filled in place by id, so a resolving invocation never appears
            // twice.
            patchTurn(assistantId, turn => ({
              ...turn,
              invocations: (turn.invocations ?? []).map(invocation =>
                invocation.id === event.id
                  ? {
                      ...invocation,
                      output: event.output,
                      isError: event.isError,
                    }
                  : invocation,
              ),
            }));
          } else if (event.type === 'ErrorEvent') {
            failed = true;
            fail({ kind: 'agent', message: event.message });
            break;
          }
        }

        // No terminal event exists: the end of the stream is completion.
        if (!failed && !controller.signal.aborted) {
          patchTurn(assistantId, turn => ({
            ...turn,
            status: { type: 'complete' },
          }));
        }
      } catch (caught) {
        // A cancelled run's state belongs to onCancel.
        if (!controller.signal.aborted) {
          const detail =
            caught instanceof Error ? caught.message : String(caught);
          fail({
            kind:
              caught instanceof ChatServiceUnavailableError
                ? 'transport'
                : 'agent',
            message:
              caught instanceof ChatServiceUnavailableError
                ? `The chat service is unavailable: ${detail}`
                : detail,
          });
        }
      } finally {
        if (runRef.current === controller) {
          runRef.current = null;
          setIsRunning(false);
        }
      }
    },
    [agentApi, commit, patchTurn, nextId],
  );

  const onNew = useCallback(
    async (message: AppendMessage) => {
      const text = textOf(message.content).trim();
      // A blank prompt appends nothing and starts nothing.
      if (!text) {
        return;
      }
      // One run at a time per conversation: a submit during a run is dropped
      // rather than interleaved with it.
      if (runRef.current) {
        return;
      }
      // Nor does a prompt go against a conversation not yet applied.
      if (optionsRef.current.isLoading) {
        return;
      }
      await runStream(text);
    },
    [runStream],
  );

  const onCancel = useCallback(async () => {
    const controller = runRef.current;
    if (!controller) {
      return;
    }
    controller.abort();
    runRef.current = null;
    setIsRunning(false);
    // Drop the partial turn rather than leaving it marked running.
    commit(turnsRef.current.filter(turn => turn.status?.type !== 'running'));
  }, [commit]);

  // The runtime hands the list back after a removal; an id we no longer hold
  // is dropped rather than resurrected, which keeps the post-cancel resync from
  // putting the abandoned turn back.
  const setMessages = useCallback(
    (next: readonly AssistantTurn[]) => {
      const known = new Map(turnsRef.current.map(turn => [turn.id, turn]));
      commit(
        next
          .map(turn => known.get(turn.id))
          .filter((turn): turn is AssistantTurn => turn !== undefined),
      );
    },
    [commit],
  );

  const setConversation = useCallback(
    (nextTurns: AssistantTurn[], nextSessionId?: string) => {
      runRef.current?.abort();
      runRef.current = null;
      setIsRunning(false);
      setError(undefined);
      sessionIdRef.current = nextSessionId;
      setSessionIdState(nextSessionId);
      commit(nextTurns);
    },
    [commit],
  );

  const startNewConversation = useCallback(
    () => setConversation([], undefined),
    [setConversation],
  );

  // Exactly the handler set design.md fixes. No onEdit and no onReload: the
  // conversation's memory is server-side, so editing or regenerating would
  // leave the agent remembering turns the page discarded. No onAddToolResult
  // and no adapters.threadList, and unstable_enableToolInvocations stays false.
  const adapter = useMemo<ExternalStoreAdapter<AssistantTurn>>(
    () => ({
      messages: turns,
      convertMessage,
      isRunning,
      isLoading,
      onNew,
      setMessages,
      onCancel,
    }),
    [turns, isRunning, isLoading, onNew, setMessages, onCancel],
  );

  return {
    adapter,
    turns,
    sessionId,
    isRunning,
    error,
    setConversation,
    startNewConversation,
  };
}
