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
  ChatApprovalDecision,
  ChatContext,
  ChatFeature,
  ConversationTurn,
  ToolApproval,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef, ChatServiceUnavailableError } from '../../api';
import { convertMessage } from './convertMessage';
import type {
  AssistantPart,
  AssistantThreadError,
  AssistantToolInvocation,
  AssistantTurn,
  AssistantTurnStatus,
} from './assistantThreadTypes';

/** The optional events this page renders. */
const FEATURES: ChatFeature[] = [
  'toolResults',
  'reasoning',
  'approvals',
  'sources',
  'suggestions',
  'done',
];

/** Shown on a turn whose stream ended without saying the run was done. */
const UNTERMINATED = 'The connection closed before the answer was finished.';

/**
 * Appends answer text. A fragment that starts a new text part, after
 * reasoning or a tool call, drops its leading line breaks: they only separate
 * it from the text before, which the parts already do.
 */
export function appendText(turn: AssistantTurn, token: string): AssistantTurn {
  const parts = [...(turn.parts ?? [])];
  const last = parts[parts.length - 1];
  if (last?.type === 'text') {
    parts[parts.length - 1] = { type: 'text', text: last.text + token };
  } else {
    const text = token.replace(/^\n+/, '');
    if (text) {
      parts.push({ type: 'text', text });
    }
  }
  return { ...turn, text: turn.text + token, parts };
}

/** Appends reasoning text to the reasoning part being streamed. */
export function appendReasoning(
  turn: AssistantTurn,
  token: string,
): AssistantTurn {
  const parts = [...(turn.parts ?? [])];
  const last = parts[parts.length - 1];
  if (last?.type === 'reasoning') {
    parts[parts.length - 1] = { type: 'reasoning', text: last.text + token };
  } else {
    parts.push({ type: 'reasoning', text: token });
  }
  return { ...turn, parts };
}

/** Whether a turn holds anything worth keeping. */
function isEmpty(turn: AssistantTurn): boolean {
  return (
    !turn.text &&
    !turn.invocations?.length &&
    !turn.parts?.some(part => part.type === 'reasoning')
  );
}

/** The status of a turn whose stream ended after `finish`, if it said so. */
function finishedStatus(
  finish: 'stop' | 'approval' | 'cancelled' | undefined,
): AssistantTurnStatus {
  if (!finish) {
    return { type: 'error', message: UNTERMINATED };
  }
  return finish === 'approval' ? { type: 'paused' } : { type: 'complete' };
}
/** Whether an approval waits for the user and can still be answered. */
function isOpen(approval: ToolApproval | undefined, now = Date.now()) {
  return (
    approval?.state === 'pending' &&
    !(approval.expiresAt && Date.parse(approval.expiresAt) < now)
  );
}
/** Whether the turn is a run paused for the user's decisions. */
function isPaused(turn: AssistantTurn | undefined): boolean {
  return turn?.status?.type === 'paused';
}
/** Calls `callback` before the next repaint, or soon where there is none. */
function nextFrame(callback: () => void): () => void {
  if (typeof window !== 'undefined' && window.requestAnimationFrame) {
    const handle = window.requestAnimationFrame(callback);
    return () => window.cancelAnimationFrame(handle);
  }
  const handle = setTimeout(callback, 16);
  return () => clearTimeout(handle);
}

/**
 * Reads the text a composer submitted. Only `text` parts carry a prompt.
 */
function textOf(content: AppendMessage['content']): string {
  return content.map(part => (part.type === 'text' ? part.text : '')).join('');
}

/** How a stored assistant turn ended, or that it waits for approval. */
function storedStatus(
  turn: ConversationTurn,
  invocations: AssistantToolInvocation[] | undefined,
): AssistantTurnStatus {
  if (turn.interrupted) {
    return { type: 'error', message: 'The run was interrupted.' };
  }
  const waiting = invocations?.some(i => i.approval?.state === 'pending');
  return waiting ? { type: 'paused' } : { type: 'complete' };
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
    const fromParts = turn.parts?.filter(part => part.type === 'tool-call');
    const invocations = (
      fromParts?.length ? fromParts : turn.toolInvocations
    )?.map(invocation => ({
      id: invocation.id,
      name: invocation.name,
      input: invocation.input,
      output: invocation.output,
      isError: invocation.isError,
      approval: invocation.approval,
    }));
    const parts = turn.parts?.map((part): AssistantPart => {
      if (part.type === 'tool-call') {
        return { type: 'tool-call', id: part.id };
      }
      return part.type === 'source'
        ? part
        : { type: part.type, text: part.text };
    });
    return {
      id: `stored-${index}`,
      role: 'assistant',
      text: turn.content,
      invocations,
      ...(parts && { parts }),
      status: storedStatus(turn, invocations),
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
  /** Prompts offered while the conversation is empty. */
  suggestions?: string[];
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
  /** What the agent proposed after its last answer. */
  const [followUps, setFollowUps] = useState<string[]>([]);

  const turnsRef = useRef<AssistantTurn[]>([]);
  const sessionIdRef = useRef<string | undefined>(undefined);
  const runRef = useRef<AbortController | null>(null);
  /** Applies the fragments the running turn has buffered. */
  const flushRef = useRef<(() => void) | undefined>(undefined);
  const idRef = useRef(0);
  /** Answers given on the paused turn that were not sent yet. */
  const decisionsRef = useRef(new Map<string, ChatApprovalDecision>());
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

  /**
   * Runs the agent and applies its events. With `resume`, the run continues
   * the turn that paused for approval instead of starting a new one.
   */
  const runStream = useCallback(
    async (input: { text: string } | { resume: ChatApprovalDecision[] }) => {
      const controller = new AbortController();
      runRef.current = controller;
      setIsRunning(true);
      setError(undefined);
      setFollowUps([]);

      const resuming = 'resume' in input;
      const pausedTurn = resuming
        ? [...turnsRef.current].reverse().find(isPaused)
        : undefined;
      const assistantId = pausedTurn?.id ?? nextId();
      if (pausedTurn) {
        patchTurn(assistantId, turn => ({
          ...turn,
          status: { type: 'running' },
        }));
      } else {
        commit([
          ...turnsRef.current,
          {
            id: nextId(),
            role: 'user',
            text: 'text' in input ? input.text : '',
          },
          {
            id: assistantId,
            role: 'assistant',
            text: '',
            invocations: [],
            parts: [],
            status: { type: 'running' },
          },
        ]);
      }

      // Fragments are applied once per frame rather than once per token, so a
      // fast stream does not re-render the thread for every token. Any other
      // event, and the end of the run, applies what is buffered first, which
      // keeps the order of parts.
      let buffered: { type: 'text' | 'reasoning'; token: string }[] = [];
      let cancelFrame: (() => void) | undefined;
      const flushBuffer = () => {
        cancelFrame?.();
        cancelFrame = undefined;
        if (!buffered.length) {
          return;
        }
        const pending = buffered;
        buffered = [];
        patchTurn(assistantId, turn =>
          pending.reduce(
            (next, fragment) =>
              fragment.type === 'text'
                ? appendText(next, fragment.token)
                : appendReasoning(next, fragment.token),
            turn,
          ),
        );
      };
      const buffer = (type: 'text' | 'reasoning', token: string) => {
        buffered.push({ type, token });
        if (!cancelFrame) {
          cancelFrame = nextFrame(flushBuffer);
        }
      };
      flushRef.current = flushBuffer;

      // A failure is page state, not assistant content. Text that already
      // arrived is kept and marked interrupted; an empty turn is dropped so no
      // blank assistant bubble is left behind.
      const fail = (failure: AssistantThreadError) => {
        flushBuffer();
        const turn = turnsRef.current.find(t => t.id === assistantId);
        if (turn && isEmpty(turn)) {
          commit(turnsRef.current.filter(t => t.id !== assistantId));
        } else {
          patchTurn(assistantId, t => ({
            ...t,
            // An approval the failed resume did not settle cannot be given
            // any more.
            invocations: t.invocations?.map(invocation =>
              resuming &&
              invocation.approval &&
              invocation.output === undefined &&
              ['pending', 'approved', 'rejected'].includes(
                invocation.approval.state,
              )
                ? {
                    ...invocation,
                    approval: { ...invocation.approval, state: 'lost' },
                  }
                : invocation,
            ),
            status: { type: 'error', message: failure.message },
          }));
        }
        setError(failure);
      };

      let failed = false;
      let finish: 'stop' | 'approval' | 'cancelled' | undefined;
      try {
        const {
          enabledActions,
          enabledSearchIndexes,
          agentName: agent,
          context,
        } = optionsRef.current;
        for await (const event of agentApi.chatStream(
          {
            userMessage: 'text' in input ? input.text : '',
            ...('resume' in input && { resume: { approvals: input.resume } }),
            sessionId: sessionIdRef.current,
            agentName: agent,
            enabledActions,
            enabledSearchIndexes,
            toolResults: true,
            features: FEATURES,
            ...(context && !resuming && { context }),
          },
          controller.signal,
        )) {
          if (controller.signal.aborted) {
            break;
          }
          if (event.type === 'ChunkEvent') {
            buffer('text', event.token);
            continue;
          }
          if (event.type === 'ReasoningEvent') {
            buffer('reasoning', event.token);
            continue;
          }
          flushBuffer();
          if (event.type === 'ResponseEvent') {
            sessionIdRef.current = event.sessionId;
            setSessionIdState(event.sessionId);
          } else if (event.type === 'ToolEvent') {
            const id = event.id ?? nextId();
            patchTurn(assistantId, turn => ({
              ...turn,
              invocations: [
                ...(turn.invocations ?? []),
                { id, name: event.name, input: event.input },
              ],
              parts: [...(turn.parts ?? []), { type: 'tool-call', id }],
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
          } else if (event.type === 'ApprovalRequestEvent') {
            patchTurn(assistantId, turn => ({
              ...turn,
              invocations: (turn.invocations ?? []).map(invocation =>
                invocation.id === event.toolCallId
                  ? {
                      ...invocation,
                      approval: {
                        id: event.approvalId,
                        state: 'pending',
                        requestedAt: new Date().toISOString(),
                        expiresAt: event.expiresAt,
                      },
                    }
                  : invocation,
              ),
            }));
          } else if (event.type === 'SourceEvent') {
            const { type: _type, ...source } = event;
            patchTurn(assistantId, turn =>
              turn.parts?.some(p => p.type === 'source' && p.id === source.id)
                ? turn
                : {
                    ...turn,
                    parts: [
                      ...(turn.parts ?? []),
                      { type: 'source', ...source },
                    ],
                  },
            );
          } else if (event.type === 'SuggestionsEvent') {
            setFollowUps(event.suggestions);
          } else if (event.type === 'DoneEvent') {
            finish = event.finishReason;
          } else if (event.type === 'ErrorEvent') {
            failed = true;
            fail({ kind: 'agent', message: event.message });
            break;
          }
        }
        if (!failed && !controller.signal.aborted) {
          flushBuffer();
          // A stream cut before the run said it was done, by a proxy or a
          // restart, is an incomplete answer, not a complete one.
          patchTurn(assistantId, turn => ({
            ...turn,
            status: finishedStatus(finish),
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
        cancelFrame?.();
        if (runRef.current === controller) {
          runRef.current = null;
          flushRef.current = undefined;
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
      await runStream({ text });
    },
    [runStream],
  );

  /**
   * Records the user's answers on the paused turn, and continues the run once
   * every approval that can still be answered has one. An approval past its
   * expiry is sent as a rejection, so the server is told about every call.
   */
  const answerApprovals = useCallback(
    async (answers: ChatApprovalDecision[]) => {
      const paused = [...turnsRef.current].reverse().find(isPaused);
      if (!paused || runRef.current || optionsRef.current.isLoading) {
        return;
      }
      for (const answer of answers) {
        decisionsRef.current.set(answer.approvalId, answer);
      }
      patchTurn(paused.id, turn => ({
        ...turn,
        invocations: turn.invocations?.map(invocation => {
          const answer =
            invocation.approval &&
            answers.find(a => a.approvalId === invocation.approval!.id);
          return answer && invocation.approval
            ? {
                ...invocation,
                approval: {
                  ...invocation.approval,
                  state:
                    answer.decision === 'approve' ? 'approved' : 'rejected',
                  ...(answer.reason && { reason: answer.reason }),
                },
              }
            : invocation;
        }),
      }));
      const invocations =
        turnsRef.current.find(t => t.id === paused.id)?.invocations ?? [];
      if (invocations.some(i => isOpen(i.approval))) {
        return;
      }
      const expired = invocations.flatMap(i =>
        i.approval?.state === 'pending'
          ? [
              {
                approvalId: i.approval.id,
                decision: 'reject' as const,
                reason: 'expired',
              },
            ]
          : [],
      );
      const resume = [...decisionsRef.current.values(), ...expired];
      decisionsRef.current.clear();
      if (resume.length > 0) {
        await runStream({ resume });
      }
    },
    [patchTurn, runStream],
  );
  const onRespondToToolApproval = useCallback(
    async (response: {
      approvalId: string;
      approved: boolean;
      reason?: string;
    }) => {
      await answerApprovals([
        {
          approvalId: response.approvalId,
          decision: response.approved ? 'approve' : 'reject',
          ...(response.reason && { reason: response.reason }),
        },
      ]);
    },
    [answerApprovals],
  );
  const onCancel = useCallback(async () => {
    const controller = runRef.current;
    if (!controller) {
      // Stopping a run that waits for approval denies what it waits for.
      const paused = [...turnsRef.current].reverse().find(isPaused);
      const waiting = (paused?.invocations ?? []).flatMap(invocation =>
        invocation.approval &&
        ['pending', 'approved', 'rejected'].includes(
          invocation.approval.state,
        ) &&
        invocation.output === undefined
          ? [invocation.approval.id]
          : [],
      );
      if (waiting.length > 0) {
        decisionsRef.current.clear();
        await answerApprovals(
          waiting.map(approvalId => ({ approvalId, decision: 'reject' })),
        );
      }
      return;
    }
    // What arrived before Stop is kept, as the backend keeps it.
    flushRef.current?.();
    flushRef.current = undefined;
    controller.abort();
    runRef.current = null;
    setIsRunning(false);
    // The partial turn is kept and marked stopped, the way the conversation
    // reads after a reload. An empty one is dropped.
    commit(
      turnsRef.current.flatMap(turn => {
        if (turn.status?.type !== 'running') {
          return [turn];
        }
        return isEmpty(turn)
          ? []
          : [{ ...turn, status: { type: 'cancelled' as const } }];
      }),
    );
  }, [commit, answerApprovals]);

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
      decisionsRef.current.clear();
      setIsRunning(false);
      setError(undefined);
      setFollowUps([]);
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

  // Exactly the handler set design.md fixes, plus the answer to an approval.
  // No onEdit and no onReload: the conversation's memory is server-side, so
  // editing or regenerating would leave the agent remembering turns the page
  // discarded. No onAddToolResult and no adapters.threadList, and
  // unstable_enableToolInvocations stays false.
  const awaitingApproval = isPaused(turns[turns.length - 1]);
  const staticSuggestions = options.suggestions;
  const suggestions = useMemo(
    () =>
      (turns.length === 0 ? staticSuggestions ?? [] : followUps).map(
        prompt => ({ prompt }),
      ),
    [turns.length, staticSuggestions, followUps],
  );
  const adapter = useMemo<ExternalStoreAdapter<AssistantTurn>>(
    () => ({
      messages: turns,
      convertMessage,
      // A run waiting for approval counts as running, so Stop stays available
      // and the composer does not take a message meanwhile.
      isRunning: isRunning || awaitingApproval,
      isLoading,
      suggestions,
      onNew,
      setMessages,
      onCancel,
      onRespondToToolApproval,
    }),
    [
      turns,
      suggestions,
      isRunning,
      awaitingApproval,
      isLoading,
      onNew,
      setMessages,
      onCancel,
      onRespondToToolApproval,
    ],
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
