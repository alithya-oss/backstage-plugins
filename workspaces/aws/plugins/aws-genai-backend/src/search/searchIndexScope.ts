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

import { ActionsServiceAction } from '@backstage/backend-plugin-api/alpha';
import { SearchIndexConfig } from '../config/config';

/**
 * Name of the input property through which an action takes the search index
 * types it reads.
 */
const INDEX_ARGUMENT = 'types';

type InputSchema = ActionsServiceAction['schema']['input'];

/**
 * Applies the search indexes enabled for a run to the actions offered to the
 * agent. The restriction is applied to the tools themselves, not to the system
 * prompt:
 *
 * - an action all of whose declared indexes are disabled is withheld;
 * - an action that takes its index as an argument has that argument restricted
 *   to the enabled indexes it declares, which are also its default;
 * - an action that reads a disabled index but takes no index argument cannot
 *   be restricted, so it is withheld.
 *
 * Actions that no index declares are left alone. Without `enabledIndexes`
 * nothing is changed.
 */
export function applySearchIndexScope(
  actions: ActionsServiceAction[],
  indexes: SearchIndexConfig[],
  enabledIndexes: string[] | undefined,
): ActionsServiceAction[] {
  if (!enabledIndexes) {
    return actions;
  }

  const enabled = new Set(enabledIndexes);
  const result: ActionsServiceAction[] = [];

  for (const action of actions) {
    const declared = indexes
      .filter(
        index =>
          index.actions.includes(action.name) ||
          index.actions.includes(action.id),
      )
      .map(index => index.type);

    if (declared.length === 0) {
      result.push(action);
      continue;
    }

    const reachable = declared.filter(type => enabled.has(type));

    if (reachable.length === 0) {
      continue;
    }

    const properties = action.schema.input.properties;
    const hasIndexArgument =
      properties !== undefined && INDEX_ARGUMENT in properties;

    if (hasIndexArgument) {
      result.push(narrowIndexArgument(action, reachable));
    } else if (reachable.length === declared.length) {
      result.push(action);
    }
  }

  return result;
}

function narrowIndexArgument(
  action: ActionsServiceAction,
  reachable: string[],
): ActionsServiceAction {
  const input = action.schema.input;
  const original = (input.properties ?? {})[INDEX_ARGUMENT];
  const description =
    typeof original === 'object' ? original.description : undefined;

  // The argument is required: a validator is not guaranteed to apply the
  // default, and an omitted argument would fall back to the action's own
  // default index, which may be disabled.
  const narrowed: InputSchema = {
    ...input,
    properties: {
      ...input.properties,
      [INDEX_ARGUMENT]: {
        type: 'array',
        description,
        items: { type: 'string', enum: reachable },
        default: reachable,
      },
    },
    required: Array.from(new Set([...(input.required ?? []), INDEX_ARGUMENT])),
  };

  return { ...action, schema: { ...action.schema, input: narrowed } };
}
