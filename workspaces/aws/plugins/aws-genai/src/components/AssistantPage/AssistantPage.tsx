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

import { useCallback, useEffect, useRef, useState } from 'react';
import { AssistantRuntimeProvider } from '@assistant-ui/react';
import { useApi } from '@backstage/core-plugin-api';
import { Button, Container, Header, Text } from '@backstage/ui';
import { RiAddLine, RiMenuLine } from '@remixicon/react';
import { useParams, useSearchParams } from 'react-router-dom';
import { agentApiRef } from '../../api';
import { Composer } from './Composer';
import { conversationTitle } from './filterConversations';
import { RunErrorBanner } from './RunErrorBanner';
import { HistorySidebar } from './HistorySidebar';
import { DownloadConversation } from './MessageActions';
import { Thread } from './Thread';
import { useConversations } from './useAgentCatalogs';
import { useAssistantChat } from './useAssistantChat';
import { useNarrowViewport } from './useNarrowViewport';
import styles from './AssistantPage.module.css';

/** Props of {@link AssistantPageContent}. */
export interface AssistantPageContentProps {
  /** Title of the page header; defaults to the name of the agent. */
  title?: string;
}

/**
 * Body of the Assistant UI page, laid out like the Software Catalog page: a
 * header with a New chat button, a filter column with the search, the filter and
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
  const conversations = useConversations(agentName);
  const {
    thread,
    runtime,
    composerProps,
    error,
    isOpeningConversation,
    selectConversation: openConversation,
    newConversation: startConversation,
  } = useAssistantChat(agentName);
  const [conversationActionError, setConversationActionError] = useState<
    string | undefined
  >();
  const isNarrow = useNarrowViewport();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // A finished run may have created or touched a stored conversation.
  const wasRunning = useRef(false);
  const { retry: refreshConversations } = conversations;
  useEffect(() => {
    if (wasRunning.current && !thread.isRunning) {
      refreshConversations();
    }
    wasRunning.current = thread.isRunning;
  }, [thread.isRunning, refreshConversations]);

  // A drawer gets out of the way of the conversation it opens.
  const selectConversation = useCallback(
    async (sessionId: string) => {
      setDrawerOpen(false);
      await openConversation(sessionId);
    },
    [openConversation],
  );
  // A hand-off from the chat modal arrives as `?session=<id>`; it opens once.
  const [searchParams] = useSearchParams();
  const handedOff = searchParams.get('session');
  const handedOffOnce = useRef(false);
  useEffect(() => {
    if (handedOff && !handedOffOnce.current) {
      handedOffOnce.current = true;
      openConversation(handedOff);
    }
  }, [handedOff, openConversation]);
  const newConversation = useCallback(() => {
    setDrawerOpen(false);
    startConversation();
  }, [startConversation]);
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
  const activeConversation = conversations.items.find(
    c => c.sessionId === thread.sessionId,
  );
  const cardTitle = activeConversation
    ? conversationTitle(activeConversation)
    : 'New chat';
  const sidebar = (
    <HistorySidebar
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
              tools={composerProps.tools.items}
              footer={
                <>
                  {error && <RunErrorBanner error={error} />}
                  <Composer {...composerProps} />
                </>
              }
            />
          </section>
        </div>
      </Container>
    </AssistantRuntimeProvider>
  );
};
