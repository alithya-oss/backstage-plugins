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
  Accordion,
  AccordionGroup,
  AccordionPanel,
  AccordionTrigger,
  Switch,
  Text,
} from '@backstage/ui';
import type { AgentToolDescriptor } from '@alithya-oss/backstage-plugins-aws-genai-common';
import styles from './SidePanel.module.css';

interface ToolGroup {
  id: string;
  title: string;
  tools: AgentToolDescriptor[];
}
/** The part of an action id before the first `:` or `.`, e.g. `catalog`. */
function prefixOf(name: string): string {
  const match = /^[^:.]+(?=[:.])/.exec(name);
  return match ? match[0] : 'other';
}
/** Peer agents form one group; actions group by the prefix of their id. */
export function groupTools(tools: readonly AgentToolDescriptor[]): ToolGroup[] {
  const groups = new Map<string, ToolGroup>();
  for (const tool of tools) {
    const isAgent = tool.kind === 'agent';
    const id = isAgent ? 'agents' : `action:${prefixOf(tool.name)}`;
    const title = isAgent ? 'Agents' : prefixOf(tool.name);
    const group = groups.get(id) ?? { id, title, tools: [] };
    group.tools.push(tool);
    groups.set(id, group);
  }
  const rank = (group: ToolGroup) => (group.id === 'agents' ? 1 : 0);
  return [...groups.values()].sort(
    (a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title),
  );
}
const plural = (n: number) => `${n} ${n === 1 ? 'tool' : 'tools'}`;
/**
 * The tools of the agent in expandable groups, each with its own switch. A
 * group header says how many tools it holds and how many are enabled.
 */
export const ToolGroups = ({
  tools,
  disabledTools,
  onToggleTool,
}: {
  tools: readonly AgentToolDescriptor[];
  disabledTools: ReadonlySet<string>;
  onToggleTool: (name: string, enabled: boolean) => void;
}) => (
  <AccordionGroup allowsMultiple>
    {groupTools(tools).map(group => {
      const enabled = group.tools.filter(
        t => !disabledTools.has(t.name),
      ).length;
      return (
        <Accordion key={group.id}>
          <AccordionTrigger
            title={group.title}
            subtitle={`${plural(group.tools.length)} · ${enabled} of ${
              group.tools.length
            } enabled`}
          />
          <AccordionPanel>
            {group.tools.map(tool => (
              <div key={tool.name} className={styles.toggle}>
                <Switch
                  label={tool.title}
                  isSelected={!disabledTools.has(tool.name)}
                  onChange={on => onToggleTool(tool.name, on)}
                />
                {tool.description && (
                  <Text as="p" variant="body-small" color="secondary">
                    {tool.description}
                  </Text>
                )}
              </div>
            ))}
          </AccordionPanel>
        </Accordion>
      );
    })}
  </AccordionGroup>
);
