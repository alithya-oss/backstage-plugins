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
import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  GenaiSource,
  GenaiSourceExtractor,
} from '@alithya-oss/backstage-plugins-aws-genai-node';

const SNIPPET_LENGTH = 200;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The output of an action, which the registry may wrap in `output`. */
function unwrap(value: unknown): unknown {
  return isObject(value) && isObject(value.output) ? value.output : value;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function snippet(text: unknown): string | undefined {
  const value = asString(text)?.replace(/\s+/g, ' ').trim();
  return value && value.length > SNIPPET_LENGTH
    ? `${value.slice(0, SNIPPET_LENGTH)}…`
    : value;
}

function fromEntity(entity: unknown): GenaiSource[] {
  if (
    !isObject(entity) ||
    !isObject(entity.metadata) ||
    typeof entity.kind !== 'string' ||
    typeof entity.metadata.name !== 'string'
  ) {
    return [];
  }
  const metadata = entity.metadata;
  const entityRef = stringifyEntityRef({
    kind: entity.kind,
    namespace: asString(metadata.namespace),
    name: metadata.name as string,
  });
  return [
    {
      kind: 'catalog',
      title: asString(metadata.title) ?? (metadata.name as string),
      entityRef,
      snippet: snippet(metadata.description),
    },
  ];
}

/** Reads a catalog location such as `/catalog/default/component/name`. */
function entityOfLocation(location: unknown): string | undefined {
  const match = /^\/catalog\/([^/]+)\/([^/]+)\/([^/]+)\/?$/.exec(
    asString(location) ?? '',
  );
  return match
    ? stringifyEntityRef({
        namespace: decodeURIComponent(match[1]),
        kind: decodeURIComponent(match[2]),
        name: decodeURIComponent(match[3]),
      })
    : undefined;
}

function parseText(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

const techDocsSearch: GenaiSourceExtractor = {
  tools: ['aws-genai:search-techdocs'],
  extract({ output }) {
    const results = (unwrap(output) as Json | undefined)?.results;
    if (!Array.isArray(results)) {
      return [];
    }
    return results.flatMap((result): GenaiSource[] => {
      const url = asString(result?.location);
      return url
        ? [
            {
              kind: 'techdocs',
              title: asString(result.title) ?? url,
              url,
              snippet: snippet(result.text),
            },
          ]
        : [];
    });
  },
};

const techDocsRead: GenaiSourceExtractor = {
  tools: ['aws-genai:read-techdocs'],
  extract({ input }) {
    const url = asString((input as Json | undefined)?.location);
    if (!url) {
      return [];
    }
    const title = url.split('/').filter(Boolean).slice(-1)[0];
    return [{ kind: 'techdocs', title: title ?? url, url }];
  },
};

const catalogSearch: GenaiSourceExtractor = {
  tools: ['aws-genai:search-catalog'],
  extract({ output }) {
    const body = unwrap(output) as Json | undefined;
    const payload = parseText(body?.response) as Json | undefined;
    const results = payload?.results;
    if (!Array.isArray(results)) {
      return [];
    }
    return results.flatMap((result): GenaiSource[] => {
      const document = result?.document as Json | undefined;
      const entityRef = entityOfLocation(document?.location);
      return entityRef
        ? [
            {
              kind: 'catalog',
              title: asString(document?.title) ?? entityRef,
              entityRef,
              snippet: snippet(document?.text),
            },
          ]
        : [];
    });
  },
};

const catalogEntity: GenaiSourceExtractor = {
  tools: ['catalog:get-catalog-entity'],
  extract: ({ output }) => fromEntity(unwrap(output)),
};

const catalogQuery: GenaiSourceExtractor = {
  tools: ['catalog:query-catalog-entities'],
  extract({ output }) {
    const items = (unwrap(output) as Json | undefined)?.items;
    return Array.isArray(items) ? items.flatMap(fromEntity) : [];
  },
};

/**
 * Extractors for the actions this plugin registers and for the catalog
 * actions of the Backstage actions registry.
 */
export const builtInSourceExtractors: GenaiSourceExtractor[] = [
  techDocsSearch,
  techDocsRead,
  catalogSearch,
  catalogEntity,
  catalogQuery,
];
