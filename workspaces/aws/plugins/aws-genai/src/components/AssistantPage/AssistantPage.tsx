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
import {
  AssistantRuntimeProvider,
  useExternalStoreRuntime,
} from '@assistant-ui/react';
import { useApi } from '@backstage/core-plugin-api';
import { ButtonIcon, Menu, MenuItem, MenuTrigger } from '@backstage/ui';
import { RiMoreLine } from '@remixicon/react';
import { useParams } from 'react-router-dom';
import { agentApiRef } from '../../api';
import { Composer } from './Composer';
import { RunErrorBanner } from './RunErrorBanner';
import { HistorySidebar } from './HistorySidebar';
import { Thread } from './Thread';
import {
  useAgentTools,
  useConversations,
  useModelStatus,
  useSearchIndexes,
} from './useAgentCatalogs';
import { toAssistantTurns, useAssistantThread } from './useAssistantThread';
import { useNarrowViewport } from './useNarrowViewport';
import styles from './AssistantPage.module.css';
import { toolKey } from './ToolGroups';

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

const COLLAPSED_KEY = 'aws-genai.sidebar.collapsed';
/** The remembered sidebar state, or `fallback` when none can be read. */
function readCollapsed(fallback: boolean): boolean {
  try {
    const stored = window.localStorage.getItem(COLLAPSED_KEY);
    return stored === null ? fallback : stored === 'true';
  } catch {
    return fallback;
  }
}
/**
 * Body of the Assistant UI page, laid out like a chat app: the history sidebar
 * on the left, and beside it the conversation thread in a centered column,
 * the run failure when there is one and the floating composer, over the
 * runtime that {@link useAssistantThread} feeds.
 */
export const AssistantPageContent = () => {
  const { agentName } = useParams() as { agentName?: string };
  if (!agentName) {
    throw new Error('agent name is not defined');
  }

  const agentApi = useApi(agentApiRef);
  const tools = useAgentTools(agentName);
  const indexes = useSearchIndexes(agentName);
  const conversations = useConversations(agentName);
  const model = useModelStatus(agentName);
  const [conversationActionError, setConversationActionError] = useState<
    string | undefined
  >();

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
  const isNarrow = useNarrowViewport();
  const [collapsed, setCollapsed] = useState(() => readCollapsed(isNarrow));
  const toggleCollapsed = useCallback(() => {
    setCollapsed(current => {
      try {
        window.localStorage.setItem(COLLAPSED_KEY, String(!current));
      } catch {
        // The choice just is not remembered.
      }
      return !current;
    });
  }, []);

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
  });
  const runtime = useExternalStoreRuntime(thread.adapter);

  // A finished run may have created or touched a stored conversation.
  const wasRunning = useRef(false);
  const { retry: refreshConversations } = conversations;
  useEffect(() => {
    if (wasRunning.current && !thread.isRunning) {
      refreshConversations();
    }
    wasRunning.current = thread.isRunning;
  }, [thread.isRunning, refreshConversations]);

  // Only the latest selection may apply, so a slow fetch cannot overwrite a
  // later choice.
  const selection = useRef(0);
  const { setConversation, startNewConversation } = thread;

  const selectConversation = useCallback(
    async (sessionId: string) => {
      // A floating sidebar gets out of the way of the conversation it opens.
      if (isNarrow) {
        setCollapsed(true);
      }
      selection.current += 1;
      const mine = selection.current;
      setIsOpeningConversation(true);
      setOpenError(undefined);
      try {
        const turns = await agentApi.getConversationTurns(agentName, sessionId);
        if (mine === selection.current) {
          setConversation(toAssistantTurns(turns ?? []), sessionId);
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
    [agentApi, agentName, setConversation, isNarrow],
  );
  const newConversation = useCallback(() => {
    selection.current += 1;
    setIsOpeningConversation(false);
    setOpenError(undefined);
    startNewConversation();
  }, [startNewConversation]);

  // A change to a stored conversation is followed by a fresh list.
  const changeConversation = useCallback(
    async (action: () => Promise<void>, failure: string) => {
      setConversationActionError(undefined);
      try {
        await action();
      } catch {
        setConversationActionError(failure);
      } finally {
        refreshConversations();
      }
    },
    [refreshConversations],
  );
  const renameConversation = useCallback(
    (sessionId: string, title: string) =>
      changeConversation(
        () => agentApi.renameConversation(agentName, sessionId, title),
        'The conversation could not be renamed.',
      ),
    [agentApi, agentName, changeConversation],
  );
  const pinConversation = useCallback(
    (sessionId: string, pinned: boolean) =>
      changeConversation(
        () => agentApi.setConversationPinned(agentName, sessionId, pinned),
        'The conversation could not be updated.',
      ),
    [agentApi, agentName, changeConversation],
  );
  const deleteConversation = useCallback(
    (sessionId: string) =>
      changeConversation(async () => {
        await agentApi.deleteConversation(agentName, sessionId);
        if (sessionId === thread.sessionId) {
          newConversation();
        }
      }, 'The conversation could not be deleted.'),
    [
      agentApi,
      agentName,
      changeConversation,
      thread.sessionId,
      newConversation,
    ],
  );
  const error =
    thread.error ??
    (openError ? { kind: 'agent' as const, message: openError } : undefined);

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div className={styles.page}>
        <HistorySidebar
          title={agentName}
          conversations={conversations}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          activeSessionId={thread.sessionId}
          isOpeningConversation={isOpeningConversation}
          onSelectConversation={selectConversation}
          onNewConversation={newConversation}
          onRenameConversation={renameConversation}
          onPinConversation={pinConversation}
          onDeleteConversation={deleteConversation}
          conversationActionError={conversationActionError}
        />
        <main className={styles.main}>
          <div className={styles.topBar}>
            <MenuTrigger>
              <ButtonIcon
                size="small"
                variant="tertiary"
                aria-label="More options"
                icon={<RiMoreLine />}
              />
              <Menu onAction={key => key === 'new' && newConversation()}>
                <MenuItem id="new">New chat</MenuItem>
              </Menu>
            </MenuTrigger>
          </div>
          <Thread />
          <div className={styles.footer}>
            {error && <RunErrorBanner error={error} />}
            <Composer
              model={model}
              tools={tools}
              indexes={indexes}
              disabledTools={disabledTools}
              disabledIndexes={disabledIndexes}
              onToggleTool={(key, enabled) => {
                setSwitchedOff(set => withMember(set, key, !enabled));
                setSwitchedOn(set => withMember(set, key, enabled));
              }}
              onToggleIndex={(type, enabled) =>
                setDisabledIndexes(set => withMember(set, type, !enabled))
              }
            />
          </div>
        </main>
      </div>
    </AssistantRuntimeProvider>
  );
};
