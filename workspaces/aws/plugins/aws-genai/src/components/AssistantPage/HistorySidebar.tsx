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
import { useEffect, useMemo, useState } from 'react';
import { identityApiRef, useApiHolder } from '@backstage/core-plugin-api';
import { Avatar, Button, ButtonIcon, Text, TextField } from '@backstage/ui';
import {
  RiEditLine,
  RiFilter3Line,
  RiLayoutLeftLine,
  RiSearchLine,
  RiUserLine,
} from '@remixicon/react';
import type { ConversationSummary } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { ConversationHistory } from './ConversationHistory';
import { filterConversations } from './filterConversations';
import { Loading, Unavailable } from './notices';
import type { CatalogState } from './useAgentCatalogs';
import styles from './HistorySidebar.module.css';
/** Props of {@link HistorySidebar}. */
export interface HistorySidebarProps {
  /** Shown as the title of the sidebar. */
  title: string;
  conversations: CatalogState<ConversationSummary>;
  /** Id of the conversation the page currently continues. */
  activeSessionId: string | undefined;
  /** Whether a stored conversation is being fetched. */
  isOpeningConversation: boolean;
  /** Whether the sidebar is reduced to its rail. */
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onSelectConversation: (sessionId: string) => void;
  onNewConversation: () => void;
  onRenameConversation: (sessionId: string, title: string) => void;
  onPinConversation: (sessionId: string, pinned: boolean) => void;
  onDeleteConversation: (sessionId: string) => void;
  /** Failure of the last rename, pin or delete, when there was one. */
  conversationActionError?: string;
}
/** The signed-in user, when the identity API can tell. */
const Profile = () => {
  const identityApi = useApiHolder().get(identityApiRef);
  const [profile, setProfile] = useState<{ name?: string; picture?: string }>();
  useEffect(() => {
    let current = true;
    identityApi
      ?.getProfileInfo()
      .then(info => {
        if (current) {
          setProfile({ name: info.displayName, picture: info.picture });
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [identityApi]);
  return (
    <div className={styles.profile}>
      {profile?.name ? (
        <Avatar
          src={profile.picture ?? ''}
          name={profile.name}
          size="small"
          purpose="decoration"
        />
      ) : (
        <RiUserLine aria-hidden size={20} />
      )}
      <Text as="span" variant="body-medium" className={styles.profileName}>
        {profile?.name ?? 'Signed in'}
      </Text>
    </div>
  );
};
/**
 * The full-height sidebar of the page: the agent's name with search and
 * collapse controls, a New chat entry and the conversations grouped by
 * recency. Collapsed, it shrinks to a rail. Presentational on purpose; the
 * page owns the state.
 */
export const HistorySidebar = (props: HistorySidebarProps) => {
  const { conversations, collapsed } = props;
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const visible = useMemo(
    () => filterConversations(conversations.items, query, pinnedOnly),
    [conversations.items, query, pinnedOnly],
  );
  const toggle = (
    <ButtonIcon
      size="small"
      variant="tertiary"
      aria-label="Toggle sidebar"
      aria-expanded={!collapsed}
      icon={<RiLayoutLeftLine />}
      onPress={props.onToggleCollapsed}
    />
  );
  if (collapsed) {
    return (
      <nav
        className={styles.sidebar}
        data-collapsed="true"
        aria-label="Conversations"
      >
        {toggle}
        <ButtonIcon
          size="small"
          variant="tertiary"
          aria-label="New chat"
          icon={<RiEditLine />}
          onPress={props.onNewConversation}
        />
      </nav>
    );
  }
  const isFiltering = query.trim() !== '' || pinnedOnly;
  return (
    <nav className={styles.sidebar} aria-label="Conversations">
      <div className={styles.header}>
        <Text
          as="h1"
          variant="body-large"
          weight="bold"
          className={styles.title}
        >
          {props.title}
        </Text>
        <ButtonIcon
          size="small"
          variant="tertiary"
          aria-label="Search conversations"
          aria-expanded={searchOpen}
          icon={<RiSearchLine />}
          onPress={() => {
            setSearchOpen(open => !open);
            setQuery('');
          }}
        />
        {toggle}
      </div>
      <Button
        size="small"
        variant="tertiary"
        iconStart={<RiEditLine />}
        className={styles.newChat}
        onPress={props.onNewConversation}
      >
        New chat
      </Button>
      {searchOpen && (
        <TextField
          aria-label="Search conversations by title"
          placeholder="Search conversations"
          size="small"
          value={query}
          onChange={setQuery}
        />
      )}
      <div className={styles.sectionHeader}>
        <Text as="h2" variant="body-small" color="secondary" weight="bold">
          {pinnedOnly ? 'Pinned' : 'All'}
        </Text>
        <ButtonIcon
          size="small"
          variant="tertiary"
          aria-label={
            pinnedOnly ? 'Show all conversations' : 'Show pinned conversations'
          }
          aria-pressed={pinnedOnly}
          icon={<RiFilter3Line />}
          onPress={() => setPinnedOnly(only => !only)}
        />
      </div>
      <div className={styles.scroll}>
        {conversations.isLoading && conversations.items.length === 0 && (
          <Loading what="conversations" />
        )}
        {!conversations.isLoading && conversations.error && (
          <Unavailable what="conversation" onRetry={conversations.retry} />
        )}
        {!conversations.isLoading &&
          !conversations.error &&
          conversations.items.length === 0 && (
            <Text as="p" variant="body-small" color="secondary">
              No conversations yet.
            </Text>
          )}
        {!conversations.isLoading &&
          !conversations.error &&
          conversations.items.length > 0 &&
          isFiltering &&
          visible.length === 0 && (
            <Text as="p" variant="body-small" color="secondary">
              No matching conversations.
            </Text>
          )}
        {props.isOpeningConversation && (
          <Text as="p" variant="body-small" color="secondary" role="status">
            Opening conversation…
          </Text>
        )}
        {props.conversationActionError && (
          <Text as="p" variant="body-small" role="alert">
            {props.conversationActionError}
          </Text>
        )}
        <ConversationHistory
          conversations={visible}
          activeSessionId={props.activeSessionId}
          isOpeningConversation={props.isOpeningConversation}
          onSelect={props.onSelectConversation}
          onRename={props.onRenameConversation}
          onPin={props.onPinConversation}
          onDelete={props.onDeleteConversation}
        />
      </div>
      <Profile />
    </nav>
  );
};
