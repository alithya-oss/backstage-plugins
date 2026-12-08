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
import { z } from 'zod';
import {
  EntityDisplayName,
  EntityRefLink,
} from '@backstage/plugin-catalog-react';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { Text } from '@backstage/ui';
import type { ToolUiComponent } from './types';
import { parseResult } from './parseResult';
import styles from './ToolUi.module.css';

const entitySchema = z
  .object({
    kind: z.string(),
    metadata: z
      .object({
        name: z.string(),
        namespace: z.string().optional(),
        title: z.string().optional(),
        description: z.string().optional(),
      })
      .passthrough(),
  })
  .passthrough();

const resultSchema = z.union([
  z.object({ items: z.array(entitySchema) }).passthrough(),
  entitySchema.transform(entity => ({ items: [entity] })),
]);

/**
 * The entities a catalog tool returned, as a list of links with their
 * descriptions. A result that is not an entity or a list of entities throws,
 * so the generic card shows it instead.
 */
const CatalogEntitiesToolUi: ToolUiComponent = ({ result }) => {
  const { items } = parseResult(resultSchema, result);
  if (items.length === 0) {
    return (
      <div className={styles.card}>
        <Text color="secondary">No entities found.</Text>
      </div>
    );
  }
  return (
    <ul className={styles.card} aria-label="Catalog entities">
      {items.map(entity => {
        const entityRef = stringifyEntityRef({
          kind: entity.kind,
          namespace: entity.metadata.namespace,
          name: entity.metadata.name,
        });
        return (
          <li key={entityRef} className={styles.item}>
            <EntityRefLink entityRef={entityRef}>
              <EntityDisplayName entityRef={entityRef} />
            </EntityRefLink>
            <Text variant="body-small" color="secondary">
              {entity.kind}
            </Text>
            {entity.metadata.description && (
              <Text variant="body-small" color="secondary">
                {entity.metadata.description}
              </Text>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default CatalogEntitiesToolUi;
