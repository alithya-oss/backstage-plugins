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
/** Lower-case, dash-separated form of a title that is safe in a file name. */
export function slugify(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || 'conversation';
}

/** `<slug of title>-YYYY-MM-DD-HHmm.md`, in local time. */
export function markdownFileName(title: string, date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(
    date.getDate(),
  )}-${p(date.getHours())}${p(date.getMinutes())}`;
  return `${slugify(title)}-${stamp}.md`;
}

/** Saves `markdown` as a file through a temporary link to an object URL. */
export function downloadMarkdown(markdown: string, fileName: string) {
  const url = URL.createObjectURL(
    new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** The text of a message, from its text parts only. */
export function messageText(message: {
  content: ReadonlyArray<{ type: string; text?: string }>;
}): string {
  return message.content
    .filter(part => part.type === 'text' && part.text)
    .map(part => part.text)
    .join('\n\n');
}

/** The whole conversation as one document, a section per message. */
export function conversationMarkdown(
  title: string,
  messages: ReadonlyArray<{
    role: string;
    content: ReadonlyArray<{ type: string; text?: string }>;
  }>,
): string {
  const sections = messages
    .map(m => ({ role: m.role, text: messageText(m) }))
    .filter(m => m.text && (m.role === 'user' || m.role === 'assistant'))
    .map(m => `## ${m.role === 'user' ? 'You' : 'Assistant'}\n\n${m.text}`);
  return `# ${title}\n\n${sections.join('\n\n')}\n`;
}
