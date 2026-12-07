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
import { matchPath, type Location } from 'react-router-dom';
import { stringifyEntityRef } from '@backstage/catalog-model';
import type { ChatContext } from '@alithya-oss/backstage-plugins-aws-genai-common';
import type { ChatModalSurface } from '../../api';
/** Route patterns the trigger is shown on when none is configured. */
export const DEFAULT_CHAT_MODAL_ROUTES = [
  '/catalog/:namespace/:kind/:name',
  '/search',
  '/catalog',
];
const ENTITY_PATTERN = '/catalog/:namespace/:kind/:name';
// The limits the backend enforces on a context.
const MAX_SEARCH_TERM = 500;
const MAX_FILTER_KEYS = 10;
const MAX_FILTER_VALUES = 20;
const MAX_FILTER_VALUE = 100;
// Filters of the search and catalog pages the agent can use; others are dropped.
const FILTER_KEYS = new Set([
  'kind',
  'type',
  'types',
  'owner',
  'owners',
  'lifecycle',
  'tags',
  'user',
  'namespace',
]);
/**
 * The surface a pattern stands for: a pattern naming an entity is the entity
 * page, one under `/search` is search, any other is the catalog.
 */
function surfaceOfPattern(pattern: string): ChatModalSurface {
  if (pattern.includes(':name')) {
    return 'entity';
  }
  return pattern.startsWith('/search') ? 'search' : 'catalog';
}
/**
 * The surface `pathname` belongs to, or undefined where the trigger is not
 * shown. Entity patterns also match the tabs of an entity page.
 */
export function surfaceForPath(
  pathname: string,
  routes: string[] = DEFAULT_CHAT_MODAL_ROUTES,
): ChatModalSurface | undefined {
  const ordered = [...routes].sort(
    (a, b) =>
      Number(surfaceOfPattern(b) === 'entity') -
      Number(surfaceOfPattern(a) === 'entity'),
  );
  const match = ordered.find(pattern =>
    matchPath(
      { path: pattern, end: surfaceOfPattern(pattern) !== 'entity' },
      pathname,
    ),
  );
  return match ? surfaceOfPattern(match) : undefined;
}
function filtersFrom(
  params: URLSearchParams,
): Record<string, string[]> | undefined {
  const filters: Record<string, string[]> = {};
  params.forEach((value, name) => {
    // `filters[kind]`, `filters[tags][]` and `filters[tags][0]`.
    const key = /^filters\[([^\]]+)\](?:\[\d*\])?$/.exec(name)?.[1];
    if (!key || !FILTER_KEYS.has(key) || !value) {
      return;
    }
    const values = filters[key] ?? [];
    if (values.length < MAX_FILTER_VALUES) {
      values.push(value.slice(0, MAX_FILTER_VALUE));
    }
    filters[key] = values;
  });
  const entries = Object.entries(filters).slice(0, MAX_FILTER_KEYS);
  return entries.length ? Object.fromEntries(entries) : undefined;
}
/** The context the user's current page gives the agent. */
export function contextFromLocation(
  surface: ChatModalSurface,
  location: Pick<Location, 'pathname' | 'search'>,
): ChatContext | undefined {
  const params = new URLSearchParams(location.search);
  if (surface === 'entity') {
    const match = matchPath(
      { path: ENTITY_PATTERN, end: false },
      location.pathname,
    );
    const { namespace, kind, name } = match?.params ?? {};
    return kind && namespace && name
      ? {
          kind: 'entity',
          entityRef: stringifyEntityRef({ kind, namespace, name }),
        }
      : undefined;
  }
  const filters = filtersFrom(params);
  if (surface === 'search') {
    const term = params.get('query')?.trim().slice(0, MAX_SEARCH_TERM);
    return {
      kind: 'search',
      ...(term && { searchTerm: term }),
      ...(filters && { filters }),
    };
  }
  return { kind: 'catalog', ...(filters && { filters }) };
}
