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
import { useMemo, useState } from 'react';
import {
  Button,
  ButtonIcon,
  Menu,
  MenuItem,
  MenuTrigger,
  Text,
  TextField,
} from '@backstage/ui';
import { RiMoreLine, RiPushpinLine } from '@remixicon/react';
import type { ConversationSummary } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { conversationTitle } from './filterConversations';
import { groupConversations } from './groupConversations';
import styles from './HistorySidebar.module.css';
/** Props of {@link ConversationHistory}. */
export interface ConversationHistoryProps {
  conversations: readonly ConversationSummary[];
  activeSessionId: string | undefined;
  isOpeningConversation: boolean;
  onSelect: (sessionId: string) => void;
  onRename: (sessionId: string, title: string) => void;
  onPin: (sessionId: string, pinned: boolean) => void;
  onDelete: (sessionId: string) => void;
}
const Row = ({
  conversation,
  props,
}: {
  conversation: ConversationSummary;
  props: ConversationHistoryProps;
}) => {
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const [draft, setDraft] = useState('');
  const title = conversationTitle(conversation);
  if (mode === 'rename') {
    const save = () => {
      const next = draft.trim();
      if (next && next !== conversation.title) {
        props.onRename(conversation.sessionId, next);
      }
      setMode('view');
    };
    return (
      <form
        className={styles.rowEdit}
        onSubmit={event => {
          event.preventDefault();
          save();
        }}
      >
        <TextField
          aria-label="Conversation title"
          size="small"
          value={draft}
          onChange={setDraft}
        />
        <Button size="small" variant="primary" type="submit">
          Save
        </Button>
        <Button
          size="small"
          variant="secondary"
          onPress={() => setMode('view')}
        >
          Cancel
        </Button>
      </form>
    );
  }
  if (mode === 'delete') {
    return (
      <div
        className={styles.rowEdit}
        role="group"
        aria-label={`Delete ${title}`}
      >
        <Text as="p" variant="body-small">
          Delete this conversation? It cannot be resumed afterwards.
        </Text>
        <Button
          size="small"
          variant="primary"
          destructive
          onPress={() => props.onDelete(conversation.sessionId)}
        >
          Confirm delete
        </Button>
        <Button
          size="small"
          variant="secondary"
          onPress={() => setMode('view')}
        >
          Cancel
        </Button>
      </div>
    );
  }
  const label = `${title}${conversation.ended ? ' (ended)' : ''}`;
  return (
    <div className={styles.row}>
      <button
        type="button"
        className={styles.conversation}
        title={label}
        aria-current={
          conversation.sessionId === props.activeSessionId ? 'true' : undefined
        }
        disabled={props.isOpeningConversation}
        onClick={() => props.onSelect(conversation.sessionId)}
      >
        {conversation.pinned && <RiPushpinLine size={14} aria-hidden />}
        <span className={styles.conversationTitle}>{label}</span>
      </button>
      <MenuTrigger>
        <ButtonIcon
          size="small"
          variant="tertiary"
          className={styles.rowMenu}
          aria-label={`Actions for ${title}`}
          icon={<RiMoreLine />}
        />
        <Menu
          onAction={key => {
            if (key === 'rename') {
              setDraft(conversation.title ?? '');
              setMode('rename');
            } else if (key === 'pin') {
              props.onPin(conversation.sessionId, !conversation.pinned);
            } else if (key === 'delete') {
              setMode('delete');
            }
          }}
        >
          <MenuItem id="rename">Rename</MenuItem>
          <MenuItem id="pin">{conversation.pinned ? 'Unpin' : 'Pin'}</MenuItem>
          <MenuItem id="delete">Delete</MenuItem>
        </Menu>
      </MenuTrigger>
    </div>
  );
};
/**
 * The stored conversations grouped by recency, pinned first, each group a grey
 * box with an uppercase header and its count. Each row is one truncated line that opens its conversation, with a menu to rename, pin or
 * delete it.
 */
export const ConversationHistory = (props: ConversationHistoryProps) => {
  const groups = useMemo(
    () => groupConversations(props.conversations),
    [props.conversations],
  );
  return (
    <>
      {groups.map(group => (
        <section
          key={group.id}
          className={styles.group}
          aria-label={group.label}
        >
          <div className={styles.groupHeader}>
            <Text
              as="h3"
              variant="body-small"
              color="secondary"
              weight="bold"
              className={styles.groupTitle}
            >
              {group.label}
            </Text>
            <Text variant="body-small" color="secondary">
              {group.conversations.length}
            </Text>
          </div>
          <ul className={styles.list}>
            {group.conversations.map(conversation => (
              <li key={conversation.sessionId}>
                <Row conversation={conversation} props={props} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
};
