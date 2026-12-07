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

import { isValidElement, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import { ButtonIcon } from '@backstage/ui';
import { RiCheckLine, RiFileCopyLine } from '@remixicon/react';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import diff from 'highlight.js/lib/languages/diff';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import yaml from 'highlight.js/lib/languages/yaml';
import styles from './MarkdownContent.module.css';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('dockerfile', dockerfile);
hljs.registerLanguage('diff', diff);
hljs.registerLanguage('go', go);
hljs.registerLanguage('java', java);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('python', python);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('yaml', yaml);

/**
 * Props for {@link MarkdownContent}.
 */
export interface MarkdownContentProps {
  /** GitHub flavored markdown to render. */
  content: string;
  className?: string;
  /** Adds a copy button to fenced code blocks. */
  copyableCode?: boolean;
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return textOf(node.props.children);
  }
  return '';
}

const HighlightedCode: Components['code'] = ({ className, children }) => {
  const language = /language-([\w+-]+)/.exec(className ?? '')?.[1];
  if (language && hljs.getLanguage(language)) {
    const html = hljs.highlight(textOf(children).replace(/\n$/, ''), {
      language,
      ignoreIllegals: true,
    }).value;
    return (
      <code
        className={`hljs language-${language}`}
        // highlight.js escapes the source text before wrapping tokens in spans.
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  return <code className={className}>{children}</code>;
};

const CodeBlockWithCopy: Components['pre'] = ({ children }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await window.navigator.clipboard.writeText(
        textOf(children).replace(/\n$/, ''),
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The clipboard is not available.
    }
  };
  return (
    <div className={styles.codeBlock}>
      <pre>{children}</pre>
      <ButtonIcon
        className={styles.copyCode}
        variant="tertiary"
        size="small"
        aria-label={copied ? 'Copied code' : 'Copy code'}
        icon={copied ? <RiCheckLine /> : <RiFileCopyLine />}
        onPress={copy}
      />
    </div>
  );
};

const components: Components = { code: HighlightedCode };
const copyableComponents: Components = {
  ...components,
  pre: CodeBlockWithCopy,
};

/**
 * Renders GitHub flavored markdown styled with Backstage UI design tokens.
 *
 * This is the plugin-local replacement for the markdown renderer that used to
 * come from the legacy Backstage core component library, which this plugin no
 * longer depends on.
 */
export const MarkdownContent = ({
  content,
  className,
  copyableCode,
}: MarkdownContentProps) => (
  <div
    className={className ? `${styles.markdown} ${className}` : styles.markdown}
  >
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={copyableCode ? copyableComponents : components}
    >
      {content}
    </ReactMarkdown>
  </div>
);
