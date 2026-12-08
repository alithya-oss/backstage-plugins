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

import { useCallback, useMemo, useRef, useState } from 'react';
import { useExternalStoreRuntime } from '@assistant-ui/react';
import { useApi } from '@backstage/core-plugin-api';
import type { ChatContext } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef } from '../../api';
import type { ComposerProps } from './Composer';
import { toolKey } from './ToolGroups';
import {
  useAgentSuggestions,
  useAgentTools,
  useModelStatus,
  useSearchIndexes,
} from './useAgentCatalogs';
import { toAssistantTurns, useAssistantThread } from './useAssistantThread';
import type { AssistantThreadError } from './assistantThreadTypes';
/** Adds or removes `value` without mutating the set. */
function withMember(set: ReadonlySet<string>, value: string, present: boolean) {
  const next = new Set(set);
  if (present) {
    next.add(value);
  } else {
    next.delete(value);
  }
  return next;
}
/** Options of {@link useAssistantChat}. */
export interface UseAssistantChatOptions {
  /** Where the conversation was opened from; sent with every run. */
  context?: ChatContext;
}
/**
 * The conversation state that the Assistant page and the chat modal share:
 * the agent's tools and search indexes with the user's switches, the model
 * status, the thread over its runtime, and opening a stored conversation.
 * History listing and its actions stay with the page.
 */
export function useAssistantChat(
  agentName: string,
  options: UseAssistantChatOptions = {},
) {
  const agentApi = useApi(agentApiRef);
  const tools = useAgentTools(agentName);
  const indexes = useSearchIndexes(agentName);
  const suggestions = useAgentSuggestions(agentName);
  const model = useModelStatus(agentName);
  // The user switches things off, so everything the backend advertises starts
  // enabled, including what it advertises after a retry.
  // Destructive tools, which the backend only advertises when the adopter opted
  // in, start disabled: the user switches them on.
  const [switchedOff, setSwitchedOff] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [switchedOn, setSwitchedOn] = useState<ReadonlySet<string>>(new Set());
  const disabledTools = useMemo(
    () =>
      new Set(
        tools.items
          .filter(t => {
            const key = toolKey(t);
            return (
              switchedOff.has(key) ||
              (t.attributes?.destructive === true && !switchedOn.has(key))
            );
          })
          .map(toolKey),
      ),
    [tools.items, switchedOff, switchedOn],
  );
  const [disabledIndexes, setDisabledIndexes] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [isOpeningConversation, setIsOpeningConversation] = useState(false);
  const [openError, setOpenError] = useState<string | undefined>();
  // An unloaded catalogue sends nothing: the run falls back to everything the
  // agent is configured with, as it did before the panel existed.
  const enabledActions = useMemo(
    () =>
      tools.error || tools.isLoading
        ? undefined
        : tools.items.map(toolKey).filter(n => !disabledTools.has(n)),
    [tools.items, tools.error, tools.isLoading, disabledTools],
  );
  const enabledSearchIndexes = useMemo(
    () =>
      indexes.error || indexes.isLoading
        ? undefined
        : indexes.items.map(i => i.type).filter(t => !disabledIndexes.has(t)),
    [indexes.items, indexes.error, indexes.isLoading, disabledIndexes],
  );
  const thread = useAssistantThread({
    agentName,
    enabledActions,
    enabledSearchIndexes,
    isLoading: isOpeningConversation,
    suggestions: suggestions.items,
    context: options.context,
  });
  const runtime = useExternalStoreRuntime(thread.adapter);
  // Only the latest selection may apply, so a slow fetch cannot overwrite a
  // later choice.
  const selection = useRef(0);
  const { setConversation, startNewConversation } = thread;
  const selectConversation = useCallback(
    async (sessionId: string) => {
      selection.current += 1;
      const mine = selection.current;
      setIsOpeningConversation(true);
      setOpenError(undefined);
      try {
        // Every branch, where the backend lists them, opened on the one the
        // user left it on.
        const branches = agentApi.getConversationBranches
          ? await agentApi.getConversationBranches(agentName, sessionId)
          : undefined;
        const turns =
          branches?.turns ??
          (await agentApi.getConversationTurns(agentName, sessionId));
        if (mine === selection.current) {
          setConversation(
            toAssistantTurns(turns ?? []),
            sessionId,
            branches?.headId,
          );
        }
      } catch (caught) {
        if (mine === selection.current) {
          setConversation([], undefined);
          // Reported as page state, like a run failure.
          setOpenError(
            caught instanceof Error ? caught.message : String(caught),
          );
        }
      } finally {
        if (mine === selection.current) {
          setIsOpeningConversation(false);
        }
      }
    },
    [agentApi, agentName, setConversation],
  );
  const newConversation = useCallback(() => {
    selection.current += 1;
    setIsOpeningConversation(false);
    setOpenError(undefined);
    startNewConversation();
  }, [startNewConversation]);
  const error: AssistantThreadError | undefined =
    thread.error ??
    (openError ? { kind: 'agent' as const, message: openError } : undefined);
  const composerProps: ComposerProps = {
    model,
    agentName,
    tools,
    indexes,
    disabledTools,
    disabledIndexes,
    onToggleTool: (key, enabled) => {
      setSwitchedOff(set => withMember(set, key, !enabled));
      setSwitchedOn(set => withMember(set, key, enabled));
    },
    onToggleIndex: (type, enabled) =>
      setDisabledIndexes(set => withMember(set, type, !enabled)),
  };
  return {
    tools,
    indexes,
    suggestions: suggestions.items,
    model,
    thread,
    runtime,
    composerProps,
    error,
    isOpeningConversation,
    selectConversation,
    newConversation,
  };
}
