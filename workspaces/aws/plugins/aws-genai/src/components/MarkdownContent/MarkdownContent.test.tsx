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
import { render, screen } from '@testing-library/react';
import { MarkdownContent } from './MarkdownContent';

const content = [
  '```ts',
  'const answer: number = 42;',
  '```',
  '',
  '```bash',
  'echo "hello" # greet',
  '```',
  '',
  '```',
  'const plain = 1;',
  '```',
  '',
  'Use `inline` code.',
].join('\n');

describe('MarkdownContent', () => {
  it('highlights fenced code blocks that declare a language', async () => {
    render(<MarkdownContent content={content} copyableCode />);

    const ts = (await screen.findByText('answer', { exact: false })).closest(
      'code',
    );
    expect(ts?.querySelector('.hljs-keyword')?.textContent).toBe('const');
    expect(ts?.querySelector('.hljs-number')?.textContent).toBe('42');

    const bash = (await screen.findByText('echo', { exact: false })).closest(
      'code',
    );
    expect(bash?.querySelector('.hljs-string')?.textContent).toBe('"hello"');
    expect(bash?.querySelector('.hljs-comment')?.textContent).toBe('# greet');
  });

  it('keeps blocks without a language and inline code plain', async () => {
    render(<MarkdownContent content={content} copyableCode />);

    const plain = (await screen.findByText('const plain = 1;')).closest('code');
    expect(plain?.querySelector('span')).toBeNull();
    expect(
      (await screen.findByText('inline')).querySelector('span'),
    ).toBeNull();
    expect(await screen.findAllByLabelText('Copy code')).toHaveLength(3);
  });
});
