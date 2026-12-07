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
import {
  Badge,
  Button,
  Switch,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from '@backstage/ui';
import { RiAddLine } from '@remixicon/react';
import type {
  AgentToolDescriptor,
  ConversationSummary,
  SearchIndexDescriptor,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { ConversationHistory } from './ConversationHistory';
import { ModelStatusCard } from './ModelStatusCard';
import { groupTools, ToolGroups } from './ToolGroups';
import type { CatalogState, ModelStatusState } from './useAgentCatalogs';
import styles from './SidePanel.module.css';
/** Props of {@link SidePanel}. */
export interface SidePanelProps {
  model: ModelStatusState;
  tools: CatalogState<AgentToolDescriptor>;
  indexes: CatalogState<SearchIndexDescriptor>;
  conversations: CatalogState<ConversationSummary>;
  /** Names of the tools the user switched off. */
  disabledTools: ReadonlySet<string>;
  /** Types of the search indexes the user switched off. */
  disabledIndexes: ReadonlySet<string>;
  onToggleTool: (name: string, enabled: boolean) => void;
  onToggleIndex: (type: string, enabled: boolean) => void;
  /** Id of the conversation the page currently continues. */
  activeSessionId: string | undefined;
  /** Whether a stored conversation is being fetched. */
  isOpeningConversation: boolean;
  onSelectConversation: (sessionId: string) => void;
  onNewConversation: () => void;
  onRenameConversation: (sessionId: string, title: string) => void;
  onPinConversation: (sessionId: string, pinned: boolean) => void;
  onDeleteConversation: (sessionId: string) => void;
  /** Failure of the last rename, pin or delete, when there was one. */
  conversationActionError?: string;
}
const Unavailable = ({
  what,
  onRetry,
}: {
  what: string;
  onRetry: () => void;
}) => (
  <div className={styles.notice} role="alert">
    <Text as="p" variant="body-small">
      The {what} list is unavailable.
    </Text>
    <Button size="small" variant="secondary" onPress={onRetry}>
      Retry {what} list
    </Button>
  </div>
);
const Section = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <section className={styles.section} aria-label={title}>
    <Text as="h2" variant="body-medium" weight="bold">
      {title}
    </Text>
    {children}
  </section>
);
const Loading = ({ what }: { what: string }) => (
  <Text as="p" variant="body-small" color="secondary" role="status">
    Loading {what}…
  </Text>
);
/**
 * The panel beside the thread: a New chat button over a Status tab (the
 * model, the tools and the search indexes a run may use) and a History tab
 * (the user's conversations). Presentational on purpose; the page owns the
 * state so that a toggle is read when the next run starts.
 */
export const SidePanel = (props: SidePanelProps) => {
  const { tools, indexes, conversations } = props;
  const noIndexEnabled =
    indexes.items.length > 0 &&
    indexes.items.every(index => props.disabledIndexes.has(index.type));
  const activeGroups = groupTools(
    tools.items.filter(tool => !props.disabledTools.has(tool.name)),
  ).map(group => group.title);
  return (
    <aside className={styles.panel} aria-label="Assistant settings">
      <Button
        size="small"
        variant="secondary"
        iconStart={<RiAddLine />}
        onPress={props.onNewConversation}
      >
        New chat
      </Button>
      <Tabs defaultSelectedKey="status">
        <TabList>
          <Tab id="status">Status</Tab>
          <Tab id="history">History</Tab>
        </TabList>
        <TabPanel id="status" className={styles.tabPanel}>
          <Section title="Model">
            <ModelStatusCard model={props.model} />
          </Section>
          <Section title="Tools">
            {tools.isLoading && <Loading what="tools" />}
            {!tools.isLoading && tools.error && (
              <Unavailable what="tool" onRetry={tools.retry} />
            )}
            <ToolGroups
              tools={tools.items}
              disabledTools={props.disabledTools}
              onToggleTool={props.onToggleTool}
            />
          </Section>
          <Section title="Search indexes">
            {indexes.isLoading && <Loading what="indexes" />}
            {!indexes.isLoading && indexes.error && (
              <Unavailable what="index" onRetry={indexes.retry} />
            )}
            {indexes.items.map(index => (
              <Switch
                key={index.type}
                label={index.title}
                isSelected={!props.disabledIndexes.has(index.type)}
                onChange={enabled => props.onToggleIndex(index.type, enabled)}
              />
            ))}
            {noIndexEnabled && (
              <Text as="p" variant="body-small" role="status">
                Every search index is disabled: the agent cannot search.
              </Text>
            )}
          </Section>
          {activeGroups.length > 0 && (
            <ul className={styles.chips} aria-label="Active tool groups">
              {activeGroups.map(group => (
                <li key={group}>
                  <Badge>{group}</Badge>
                </li>
              ))}
            </ul>
          )}
        </TabPanel>
        <TabPanel id="history" className={styles.tabPanel}>
          <Section title="Conversations">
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
              conversations={conversations.items}
              activeSessionId={props.activeSessionId}
              isOpeningConversation={props.isOpeningConversation}
              onSelect={props.onSelectConversation}
              onRename={props.onRenameConversation}
              onPin={props.onPinConversation}
              onDelete={props.onDeleteConversation}
            />
          </Section>
        </TabPanel>
      </Tabs>
    </aside>
  );
};
