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
import { Button, Container, Header, Text } from '@backstage/ui';
import { RiAddLine, RiMenuLine } from '@remixicon/react';
import { useParams } from 'react-router-dom';
import { agentApiRef } from '../../api';
import { Composer } from './Composer';
import { conversationTitle } from './filterConversations';
import { RunErrorBanner } from './RunErrorBanner';
import { HistorySidebar } from './HistorySidebar';
import { DownloadConversation } from './MessageActions';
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

/** Props of {@link AssistantPageContent}. */
export interface AssistantPageContentProps {
  /** Title of the page header; defaults to the name of the agent. */
  title?: string;
}

/**
 * Body of the Assistant UI page, laid out like the Software Catalog page: a
 * header with a New chat button, a filter column with the agent, the model and
 * the conversation history, and beside it a card with the conversation thread
 * in a centered column, the run failure when there is one and the docked
 * composer, over the runtime that {@link useAssistantThread} feeds. Under the
 * narrow breakpoint the filter column opens as a drawer.
 */
export const AssistantPageContent = ({
  title: pageTitle,
}: AssistantPageContentProps) => {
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
  const [drawerOpen, setDrawerOpen] = useState(false);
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
      // A drawer gets out of the way of the conversation it opens.
      setDrawerOpen(false);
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
    [agentApi, agentName, setConversation],
  );
  const newConversation = useCallback(() => {
    selection.current += 1;
    setIsOpeningConversation(false);
    setOpenError(undefined);
    setDrawerOpen(false);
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

  const activeConversation = conversations.items.find(
    c => c.sessionId === thread.sessionId,
  );
  const cardTitle = activeConversation
    ? conversationTitle(activeConversation)
    : 'New chat';
  const sidebar = (
    <HistorySidebar
      agentName={agentName}
      model={model}
      conversations={conversations}
      activeSessionId={thread.sessionId}
      isOpeningConversation={isOpeningConversation}
      onSelectConversation={selectConversation}
      onRenameConversation={renameConversation}
      onPinConversation={pinConversation}
      onDeleteConversation={deleteConversation}
      conversationActionError={conversationActionError}
    />
  );
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Header
        title={pageTitle ?? agentName}
        customActions={
          <Button
            variant="primary"
            iconStart={<RiAddLine />}
            onPress={newConversation}
          >
            New chat
          </Button>
        }
      />
      <Container className={styles.container}>
        <div className={styles.layout}>
          {isNarrow ? (
            <div className={styles.drawerAnchor}>
              <Button
                size="small"
                variant="secondary"
                iconStart={<RiMenuLine />}
                aria-expanded={drawerOpen}
                onPress={() => setDrawerOpen(open => !open)}
              >
                Conversations
              </Button>
              {drawerOpen && <div className={styles.drawer}>{sidebar}</div>}
            </div>
          ) : (
            <div className={styles.filters}>{sidebar}</div>
          )}
          <section className={styles.card} aria-label="Conversation">
            <div className={styles.cardHeader}>
              <Text as="h3" variant="title-x-small" weight="bold">
                {cardTitle}
              </Text>
              <DownloadConversation title={cardTitle} />
            </div>
            <Thread
              title={cardTitle}
              footer={
                <>
                  {error && <RunErrorBanner error={error} />}
                  <Composer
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
                </>
              }
            />
          </section>
        </div>
      </Container>
    </AssistantRuntimeProvider>
  );
};
