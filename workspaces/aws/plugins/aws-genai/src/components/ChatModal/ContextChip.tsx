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
import { ButtonIcon, Text } from '@backstage/ui';
import { RiCloseLine } from '@remixicon/react';
import type { ChatContext } from '@alithya-oss/backstage-plugins-aws-genai-common';
import styles from './ChatModal.module.css';

function describeFilters(filters: Record<string, string[]> | undefined) {
  return Object.entries(filters ?? {})
    .map(([key, values]) => `${key}=${values.join('|')}`)
    .join(', ');
}
/** Says in words what the agent is told about where the user is. */
export function describeContext(context: ChatContext): string {
  if (context.kind === 'entity') {
    return context.entityRef;
  }
  const filters = describeFilters(context.filters);
  if (context.kind === 'search') {
    return ['Search', context.searchTerm, filters].filter(Boolean).join(': ');
  }
  return filters ? `Catalog: ${filters}` : 'Catalog (all entities)';
}
/** The context the next messages carry, which the user can remove. */
export const ContextChip = ({
  context,
  onRemove,
}: {
  context: ChatContext;
  onRemove: () => void;
}) => (
  <div className={styles.chip}>
    <Text variant="body-small">{describeContext(context)}</Text>
    <ButtonIcon
      size="small"
      variant="tertiary"
      aria-label="Remove context"
      icon={<RiCloseLine />}
      onPress={onRemove}
    />
  </div>
);
