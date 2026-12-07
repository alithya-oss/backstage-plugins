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
import type { ReactNode } from 'react';
import { DialogTrigger, Popover, Switch, Text } from '@backstage/ui';
import type {
  AgentToolDescriptor,
  SearchIndexDescriptor,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { Loading, Unavailable } from './notices';
import { ToolGroups } from './ToolGroups';
import type { CatalogState } from './useAgentCatalogs';
import styles from './Composer.module.css';
/** What the tools popover shows and changes. */
export interface ComposerToolsProps {
  tools: CatalogState<AgentToolDescriptor>;
  indexes: CatalogState<SearchIndexDescriptor>;
  /** Names of the tools the user switched off. */
  disabledTools: ReadonlySet<string>;
  /** Types of the search indexes the user switched off. */
  disabledIndexes: ReadonlySet<string>;
  onToggleTool: (name: string, enabled: boolean) => void;
  onToggleIndex: (type: string, enabled: boolean) => void;
}
/** The tool and search index switches, grouped and scrollable. */
export const ToolsPanel = (props: ComposerToolsProps) => {
  const { tools, indexes } = props;
  const noIndexEnabled =
    indexes.items.length > 0 &&
    indexes.items.every(index => props.disabledIndexes.has(index.type));
  return (
    <div className={styles.toolsPanel}>
      <section className={styles.toolsSection} aria-label="Tools">
        <Text as="h2" variant="body-medium" weight="bold">
          Tools
        </Text>
        {tools.isLoading && <Loading what="tools" />}
        {!tools.isLoading && tools.error && (
          <Unavailable what="tool" onRetry={tools.retry} />
        )}
        <ToolGroups
          tools={tools.items}
          disabledTools={props.disabledTools}
          onToggleTool={props.onToggleTool}
        />
      </section>
      <section className={styles.toolsSection} aria-label="Search indexes">
        <Text as="h2" variant="body-medium" weight="bold">
          Search indexes
        </Text>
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
      </section>
    </div>
  );
};
/** Opens {@link ToolsPanel} in a popover anchored to `trigger`. */
export const ToolsPopover = ({
  trigger,
  ...props
}: ComposerToolsProps & { trigger: ReactNode }) => (
  <DialogTrigger>
    {trigger}
    <Popover
      placement="top start"
      aria-label="Tools and search indexes"
      hideArrow
    >
      <ToolsPanel {...props} />
    </Popover>
  </DialogTrigger>
);
