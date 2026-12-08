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
import { Text } from '@backstage/ui';
import { useLinkHref } from '../SourcesList/useLinkHref';
import type { ToolUiComponent } from './types';
import { parseResult } from './parseResult';
import styles from './ToolUi.module.css';

const resultSchema = z.object({
  results: z.array(
    z.object({
      location: z.string(),
      title: z.string().optional(),
      text: z.string().optional(),
    }),
  ),
});

const Result = ({
  location,
  title,
  text,
}: {
  location: string;
  title?: string;
  text?: string;
}) => {
  const href = useLinkHref(location);
  return (
    <li className={styles.item}>
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {title || location}
        </a>
      ) : (
        <span>{title || location}</span>
      )}
      {text && (
        <Text variant="body-small" color="secondary" className={styles.clamp}>
          {text}
        </Text>
      )}
    </li>
  );
};

/**
 * The pages a TechDocs search found, as a list of links with a short excerpt.
 * A result of another shape throws, so the generic card shows it instead.
 */
const TechDocsResultsToolUi: ToolUiComponent = ({ result }) => {
  const { results } = parseResult(resultSchema, result);
  if (results.length === 0) {
    return (
      <div className={styles.card}>
        <Text color="secondary">No documentation found.</Text>
      </div>
    );
  }
  return (
    <ul className={styles.card} aria-label="TechDocs results">
      {results.map(item => (
        <Result key={item.location} {...item} />
      ))}
    </ul>
  );
};

export default TechDocsResultsToolUi;
