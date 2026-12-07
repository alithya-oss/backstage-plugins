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
import { SearchField, Select, Text, TextField } from '@backstage/ui';
import type { ConversationSummary } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { ConversationHistory } from './ConversationHistory';
import { filterConversations } from './filterConversations';
import { ModelSelector } from './ModelSelector';
import { Loading, Unavailable } from './notices';
import type { CatalogState, ModelStatusState } from './useAgentCatalogs';
import styles from './HistorySidebar.module.css';
/** Props of {@link HistorySidebar}. */
export interface HistorySidebarProps {
  /** Name of the agent, shown in the read-only Agent field. */
  agentName: string;
  /** Status of the agent's model, shown in the Model field. */
  model: ModelStatusState;
  conversations: CatalogState<ConversationSummary>;
  /** Id of the conversation the page currently continues. */
  activeSessionId: string | undefined;
  /** Whether a stored conversation is being fetched. */
  isOpeningConversation: boolean;
  onSelectConversation: (sessionId: string) => void;
  onRenameConversation: (sessionId: string, title: string) => void;
  onPinConversation: (sessionId: string, pinned: boolean) => void;
  onDeleteConversation: (sessionId: string) => void;
  /** Failure of the last rename, pin or delete, when there was one. */
  conversationActionError?: string;
}
const SHOW_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'pinned', label: 'Pinned' },
];

/**
 * The filter column of the page, laid out like the Software Catalog's: the
 * read-only Agent and Model fields, a search field and a Show filter, then the
 * conversations grouped by recency in grey boxes. Presentational on purpose;
 * the page owns the state.
 */
export const HistorySidebar = (props: HistorySidebarProps) => {
  const { conversations } = props;
  const [query, setQuery] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const visible = useMemo(
    () => filterConversations(conversations.items, query, pinnedOnly),
    [conversations.items, query, pinnedOnly],
  );
  const isFiltering = query.trim() !== '' || pinnedOnly;
  return (
    <nav className={styles.sidebar} aria-label="Conversations">
      <TextField
        label="Agent"
        size="medium"
        isReadOnly
        value={props.agentName}
      />
      <ModelSelector model={props.model} />
      <SearchField
        label="Search"
        aria-label="Search conversations by title"
        placeholder="Search conversations"
        size="medium"
        value={query}
        onChange={setQuery}
      />
      <Select
        label="Show"
        size="medium"
        options={SHOW_OPTIONS}
        selectedKey={pinnedOnly ? 'pinned' : 'all'}
        onSelectionChange={key => setPinnedOnly(key === 'pinned')}
      />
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
    </nav>
  );
};
