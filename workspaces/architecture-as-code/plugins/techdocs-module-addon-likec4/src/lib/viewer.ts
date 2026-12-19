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
import { CompoundEntityRef } from '@backstage/catalog-model';

/**
 * Path of a viewer inside the docs site: relative, lowercase, no `..`, and
 * ending in `.html`. Page content cannot point the frame outside the site.
 */
const VIEWER_PATH = /^(?!.*\.\.)[a-z0-9][a-z0-9_\-/]*\.html$/;

/** Height of the viewer frame: most of the window, at most 1000px. */
export const VIEWER_HEIGHT = 'min(85vh, 1000px)';

/** Returns the viewer path of a placeholder, or `undefined` if invalid. */
export function viewerPath(el: HTMLElement): string | undefined {
  const file = el.dataset.likec4Viewer ?? '';
  return VIEWER_PATH.test(file) ? file : undefined;
}

/** URL of the docs site of the entity, without a trailing slash. */
export function buildSiteUrl(
  storageUrl: string,
  entityRef: CompoundEntityRef,
): string {
  const { namespace, kind, name } = entityRef;
  return `${storageUrl.replace(/\/+$/, '')}/${namespace}/${kind}/${name}`;
}

/**
 * Points the relative `./` asset URLs of the viewer page at the docs site, and
 * sends the TechDocs cookie with module scripts and stylesheets.
 */
export function rewriteViewerHtml(html: string, dirUrl: string): string {
  return html
    .replace(
      / (src|href)="\.\/([^"]+)"/g,
      (_m, attr, path) => ` ${attr}="${dirUrl}${path}"`,
    )
    .replace(/ crossorigin(="[^"]*")?/g, ' crossorigin="use-credentials"');
}

/** The message shown in place of the viewer, from the HTTP status. */
export function viewerFailureMessage(status: number | undefined): string {
  return status === 401 || status === 403
    ? `LikeC4 viewer could not be loaded: access was refused (${status}).`
    : `LikeC4 viewer could not be loaded${status ? ` (${status})` : ''}.`;
}

/**
 * Replaces a `<div data-likec4-viewer="path/index.html">` placeholder with a
 * frame on the full LikeC4 viewer (`likec4 build`) published in the docs site.
 *
 * TechDocs serves HTML files as `text/plain` and removes frames on hosts that
 * are not allow-listed, so the viewer cannot be framed by URL. The page is
 * fetched (authenticated), its assets are pointed at the docs site, and it is
 * rendered with `srcdoc`.
 */
export async function mountViewer(
  el: HTMLElement,
  siteUrl: string,
  fetchFn: typeof fetch,
): Promise<void> {
  const file = viewerPath(el);
  if (!file || el.dataset.likec4Mounted) return;
  el.dataset.likec4Mounted = 'true';
  const url = `${siteUrl}/${file}`;
  let response: Response;
  try {
    response = await fetchFn(url);
  } catch (error) {
    el.textContent = viewerFailureMessage(undefined);
    throw error;
  }
  if (!response.ok) {
    el.textContent = viewerFailureMessage(response.status);
    throw new Error(
      `LikeC4 viewer request failed (${response.status}): ${url}`,
    );
  }
  const dirUrl = `${siteUrl}/${file.replace(/[^/]*$/, '')}`;
  const frame = document.createElement('iframe');
  frame.title = el.dataset.likec4Title || 'LikeC4 viewer';
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  frame.style.width = '100%';
  frame.style.height = VIEWER_HEIGHT;
  frame.style.border = '1px solid rgba(127, 127, 127, 0.3)';
  frame.style.borderRadius = '4px';
  frame.srcdoc = rewriteViewerHtml(await response.text(), dirUrl);
  el.replaceChildren(frame);
}
