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

import { useMemo, type ReactNode } from 'react';
import {
  MessagePrimitive,
  SuggestionPrimitive,
  ThreadPrimitive,
  useAuiState,
} from '@assistant-ui/react';
import { Text } from '@backstage/ui';
import type {
  AgentToolDescriptor,
  ConversationSource,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { RiArrowDownLine, RiLoader4Line } from '@remixicon/react';
import { MessageActions } from './MessageActions';
import { BranchAction, BranchPicker, EditComposer } from './BranchControls';
import { MarkdownText } from './MarkdownText';
import { ReasoningPart } from './ReasoningPart';
import { ToolTitlesContext } from './ToolCallCard';
import { SOURCE_METADATA_KEY } from './convertMessage';
import { SourcesList } from '../SourcesList';
import { ToolUi, ToolUiContext } from '../ToolUi';
import styles from './Thread.module.css';

const UserMessage = () => (
  <MessagePrimitive.Root className={styles.userTurn}>
    <div className={styles.userColumn}>
      <div className={styles.userBubble}>
        <MessagePrimitive.Parts />
      </div>
      <div className={styles.userActions}>
        <BranchPicker />
        <BranchAction kind="edit" />
      </div>
    </div>
  </MessagePrimitive.Root>
);
const UserEditComposer = () => (
  <div className={styles.userTurn}>
    <div className={styles.editColumn}>
      <EditComposer />
    </div>
  </div>
);

/** The sources of the message, in the order they were cited. */
const MessageSources = () => {
  const content = useAuiState(state => state.message.content);
  const sources = useMemo(
    () =>
      content.flatMap((part): ConversationSource[] => {
        if (part.type !== 'source') {
          return [];
        }
        const own = part.providerMetadata?.[SOURCE_METADATA_KEY] as
          | Partial<ConversationSource>
          | undefined;
        return [
          {
            id: part.id,
            kind: own?.kind ?? 'web',
            title: part.title ?? part.url ?? part.id,
            ...(part.url && { url: part.url }),
            ...(own?.entityRef && { entityRef: own.entityRef }),
            ...(own?.snippet && { snippet: own.snippet }),
          },
        ];
      }),
    [content],
  );
  return <SourcesList sources={sources} />;
};
/**
 * The prompts the thread offers: the agent's own while the conversation is
 * empty, what it proposed after an answer once it has begun. Each sends on a
 * click.
 */
const Suggestions = ({ starters }: { starters: boolean }) => {
  const isEmpty = useAuiState(state => state.thread.isEmpty);
  const count = useAuiState(state => state.thread.suggestions.length);
  if (count === 0 || (isEmpty && !starters)) {
    return null;
  }
  return (
    <div
      className={isEmpty ? styles.starters : styles.followUps}
      aria-label={isEmpty ? 'Suggestions' : 'Suggested follow-ups'}
      role="group"
    >
      <ThreadPrimitive.Suggestions>
        {({ suggestion }) => (
          <SuggestionPrimitive.Trigger send className={styles.suggestion}>
            {suggestion.title ?? suggestion.prompt}
          </SuggestionPrimitive.Trigger>
        )}
      </ThreadPrimitive.Suggestions>
    </div>
  );
};

const AssistantMessage = ({ title }: { title: string }) => {
  const isInterrupted = useAuiState(
    state =>
      state.message.status?.type === 'incomplete' &&
      state.message.status.reason !== 'cancelled',
  );
  const isStopped = useAuiState(
    state =>
      state.message.status?.type === 'incomplete' &&
      state.message.status.reason === 'cancelled',
  );

  return (
    <MessagePrimitive.Root className={styles.assistantTurn}>
      <MessagePrimitive.Parts
        components={{
          Text: MarkdownText,
          Reasoning: ReasoningPart,
          tools: { Fallback: ToolUi },
        }}
      />
      <MessageSources />
      {isInterrupted && (
        <Text color="secondary" className={styles.interrupted}>
          Interrupted: this reply is incomplete.
        </Text>
      )}
      {isStopped && (
        <Text color="secondary" className={styles.interrupted}>
          Stopped
        </Text>
      )}
      <MessageActions title={title} />
    </MessagePrimitive.Root>
  );
};

/**
 * The conversation: a viewport that follows the latest content, with the
 * user turns as right-aligned pills and the assistant turns as plain markdown
 * in a centered column, an indication while a run is in flight and a button
 * that scrolls back down.
 */
export const Thread = ({
  footer,
  title,
  tools = [],
  starters = true,
}: {
  footer?: ReactNode;
  /** Conversation title, used to name downloaded answers. */
  title: string;
  /** The agent's tools, so a tool call shows its display title. */
  tools?: readonly AgentToolDescriptor[];
  /**
   * Whether the empty conversation shows the agent's suggestions. A surface
   * with its own starters turns this off and keeps only the follow-ups.
   */
  starters?: boolean;
}) => {
  const toolTitles = useMemo(
    () =>
      new Map(
        tools.flatMap(tool => [
          [tool.name, tool.title] as const,
          ...(tool.id ? [[tool.id, tool.title] as const] : []),
        ]),
      ),
    [tools],
  );
  const toolUis = useMemo(
    () => ({
      actionIds: new Map(
        tools.flatMap(tool => (tool.id ? [[tool.name, tool.id] as const] : [])),
      ),
    }),
    [tools],
  );
  const Assistant = useMemo(
    () => () => <AssistantMessage title={title} />,
    [title],
  );
  const isWaiting = useAuiState(
    state =>
      state.thread.messages[state.thread.messages.length - 1]?.status?.type ===
      'requires-action',
  );
  const isRunning = useAuiState(state => state.thread.isRunning) && !isWaiting;

  return (
    <ToolTitlesContext.Provider value={toolTitles}>
      <ToolUiContext.Provider value={toolUis}>
        <ThreadPrimitive.Root className={styles.root}>
          <ThreadPrimitive.Viewport className={styles.viewport}>
            <div className={styles.column}>
              <ThreadPrimitive.Empty>
                <div className={styles.empty}>
                  <Text as="h2" variant="title-small">
                    How can I help?
                  </Text>
                  <Text color="secondary">
                    Ask the assistant something to begin.
                  </Text>
                </div>
              </ThreadPrimitive.Empty>
              <ThreadPrimitive.Messages
                components={{
                  UserMessage,
                  EditComposer: UserEditComposer,
                  AssistantMessage: Assistant,
                }}
              />
              {!isRunning && !isWaiting && <Suggestions starters={starters} />}
              {isRunning && (
                <div className={styles.running} role="status">
                  <RiLoader4Line aria-hidden size={16} />
                  <Text color="secondary">The assistant is working…</Text>
                </div>
              )}
            </div>
          </ThreadPrimitive.Viewport>
          <div className={styles.floating}>
            <div className={styles.floatingInner}>
              <div className={styles.scrollAnchor}>
                {/* The primitive disables this control while the thread is at the
              bottom, and the style hides it then. */}
                <ThreadPrimitive.ScrollToBottom
                  className={styles.scrollToBottom}
                  aria-label="Scroll to bottom"
                >
                  <RiArrowDownLine aria-hidden size={20} />
                </ThreadPrimitive.ScrollToBottom>
              </div>
              {footer}
            </div>
          </div>
        </ThreadPrimitive.Root>
      </ToolUiContext.Provider>
    </ToolTitlesContext.Provider>
  );
};
