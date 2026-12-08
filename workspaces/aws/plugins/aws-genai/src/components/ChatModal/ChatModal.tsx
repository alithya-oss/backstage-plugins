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
import { useEffect, useState } from 'react';
import { AssistantRuntimeProvider } from '@assistant-ui/react';
import { useRouteRef } from '@backstage/core-plugin-api';
import { Button, Dialog, DialogBody, DialogHeader, Text } from '@backstage/ui';
import { RiAddLine, RiExternalLinkLine } from '@remixicon/react';
import { useNavigate } from 'react-router-dom';
import type { ChatContext } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { Composer } from '../AssistantPage/Composer';
import { ModelStatusChip } from '../AssistantPage/ModelStatusChip';
import { RunErrorBanner } from '../AssistantPage/RunErrorBanner';
import { Thread } from '../AssistantPage/Thread';
import { useAssistantChat } from '../AssistantPage/useAssistantChat';
import { useNarrowViewport } from '../AssistantPage/useNarrowViewport';
import { assistantRouteRef } from '../../routes';
import { ContextChip } from './ContextChip';
import { StarterPrompts } from './StarterPrompts';
import { starterPrompts } from './starterPrompts';
import styles from './ChatModal.module.css';
/** Props of {@link ChatModal}. */
export interface ChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  agentName: string;
  /** Where the chat was opened from; the user can remove it. */
  context?: ChatContext;
  /** Told when a run starts and ends. */
  onRunningChange?: (isRunning: boolean) => void;
}
/**
 * The assistant in a dialog: the conversation, the composer with its model
 * selector and the context chip of the Assistant page, without the history column. The
 * conversation lives above the dialog, so it keeps running while the dialog is
 * closed and the same component stays mounted.
 */
export const ChatModal = ({
  isOpen,
  onClose,
  agentName,
  context,
  onRunningChange,
}: ChatModalProps) => {
  const [contextRemoved, setContextRemoved] = useState(false);
  const activeContext = contextRemoved ? undefined : context;
  const chat = useAssistantChat(agentName, { context: activeContext });
  const { thread } = chat;
  const isNarrow = useNarrowViewport();
  const navigate = useNavigate();
  const assistantLink = useRouteRef(assistantRouteRef);
  useEffect(() => {
    onRunningChange?.(thread.isRunning);
  }, [thread.isRunning, onRunningChange]);
  const openInAssistant = () => {
    const path = assistantLink?.({ agentName });
    if (path && thread.sessionId) {
      onClose();
      navigate(`${path}?session=${encodeURIComponent(thread.sessionId)}`);
    }
  };
  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={open => {
        if (!open) {
          onClose();
        }
      }}
      width={isNarrow ? '100vw' : 760}
      height={isNarrow ? '100vh' : '80vh'}
    >
      <DialogHeader>
        <span className={styles.title}>
          Ask the assistant
          <ModelStatusChip model={chat.model} />
        </span>
      </DialogHeader>
      <DialogBody>
        <AssistantRuntimeProvider runtime={chat.runtime}>
          <div className={styles.content}>
            <div className={styles.toolbar}>
              <Text variant="body-small" color="secondary">
                Agent: {agentName}
              </Text>
              <div className={styles.spacer} />
              <Button
                size="small"
                variant="secondary"
                iconStart={<RiExternalLinkLine />}
                isDisabled={!thread.sessionId || !assistantLink}
                onPress={openInAssistant}
              >
                Open in Assistant
              </Button>
              <Button
                size="small"
                variant="secondary"
                iconStart={<RiAddLine />}
                onPress={chat.newConversation}
              >
                New chat
              </Button>
            </div>
            {activeContext && (
              <div className={styles.chips}>
                <ContextChip
                  context={activeContext}
                  onRemove={() => setContextRemoved(true)}
                />
              </div>
            )}
            <div className={styles.thread}>
              <Thread
                title="Ask the assistant"
                starters={false}
                tools={chat.tools.items}
                footer={
                  <>
                    {chat.error && <RunErrorBanner error={chat.error} />}
                    <StarterPrompts
                      prompts={
                        !activeContext && chat.suggestions.length > 0
                          ? chat.suggestions
                          : starterPrompts(activeContext)
                      }
                    />
                    <Composer {...chat.composerProps} />
                  </>
                }
              />
            </div>
          </div>
        </AssistantRuntimeProvider>
      </DialogBody>
    </Dialog>
  );
};
