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
import { Component, type ReactNode } from 'react';
import {
  RiBookOpenLine,
  RiExternalLinkLine,
  RiFileTextLine,
  RiNodeTree,
} from '@remixicon/react';
import { Text } from '@backstage/ui';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import type { ConversationSource } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { useLinkHref } from './useLinkHref';
import styles from './SourcesList.module.css';

/** The key that makes two sources one: the entity, else the address. */
export function sourceKey(source: ConversationSource): string {
  return source.entityRef ?? source.url ?? source.id;
}

/** Keeps the first of each source, in the order they were cited. */
export function dedupeSources(
  sources: readonly ConversationSource[],
): ConversationSource[] {
  const seen = new Set<string>();
  return sources.filter(source => {
    const key = sourceKey(source);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/** Shows the fallback when the entity link cannot render. */
class LinkBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  static getDerivedStateFromError() {
    return { failed: true };
  }
  state = { failed: false };
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const Icon = ({ kind }: { kind: string }) => {
  switch (kind) {
    case 'techdocs':
      return <RiBookOpenLine aria-hidden size={16} />;
    case 'catalog':
      return <RiNodeTree aria-hidden size={16} />;
    case 'web':
      return <RiExternalLinkLine aria-hidden size={16} />;
    default:
      return <RiFileTextLine aria-hidden size={16} />;
  }
};

const SourceLink = ({ source }: { source: ConversationSource }) => {
  const href = useLinkHref(source.url);
  const plain = <span>{source.title}</span>;
  if (source.entityRef) {
    return (
      <LinkBoundary fallback={plain}>
        <EntityRefLink entityRef={source.entityRef} title={source.title} />
      </LinkBoundary>
    );
  }
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {source.title}
    </a>
  ) : (
    plain
  );
};

/**
 * The sources an answer cites, numbered in the order they were found, each
 * with its type and a link when it has a safe one.
 * A source cited twice is listed once.
 */
export const SourcesList = ({
  sources,
}: {
  sources: readonly ConversationSource[];
}) => {
  const unique = dedupeSources(sources);
  if (unique.length === 0) {
    return null;
  }
  return (
    <section className={styles.sources} aria-label="Sources">
      <Text as="h4" variant="body-small" weight="bold">
        Sources
      </Text>
      <ol className={styles.list}>
        {unique.map((source, index) => (
          <li key={sourceKey(source)} className={styles.item}>
            <span className={styles.number}>[{index + 1}]</span>
            <Icon kind={source.kind} />
            <SourceLink source={source} />
          </li>
        ))}
      </ol>
    </section>
  );
};
