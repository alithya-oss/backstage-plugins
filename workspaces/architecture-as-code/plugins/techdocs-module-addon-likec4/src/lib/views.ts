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

const PROJECT_PATTERN = /^[a-z][a-z0-9_-]*$/;
const SUFFIX = '-view';
const ROOT_TAG = 'likec4-view';

/** Height of a view taller than wide: most of the window, at most 1000px. */
export const TALL_VIEW_HEIGHT = 'min(85vh, 1000px)';

/** One group of view elements that are defined by the same script. */
export type ViewGroup = {
  /** Project name, or `undefined` for the root project. */
  project?: string;
  elements: HTMLElement[];
};

/**
 * Keeps the elements that `mkdocs-likec4` generates (`likec4-view` and
 * `{project}-view`) and groups them by project. Tags with an invalid project
 * name are ignored, so page content cannot build an arbitrary script URL.
 */
export function groupViewElements(elements: HTMLElement[]): ViewGroup[] {
  const groups = new Map<string, ViewGroup>();
  for (const element of elements) {
    const tag = element.tagName.toLowerCase();
    if (!tag.endsWith(SUFFIX)) continue;
    const project = tag === ROOT_TAG ? undefined : tag.slice(0, -SUFFIX.length);
    if (project !== undefined && !PROJECT_PATTERN.test(project)) continue;
    const key = project ?? '';
    const group = groups.get(key) ?? { project, elements: [] };
    group.elements.push(element);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/**
 * Builds the URL of the script that `mkdocs-likec4` writes in the built site.
 * It only depends on the entity and the storage URL, never on page content.
 */
export function buildScriptUrl(
  storageUrl: string,
  entityRef: CompoundEntityRef,
  project?: string,
): string {
  const { namespace, kind, name } = entityRef;
  const file = project ? `likec4_views_${project}.js` : 'likec4_views.js';
  const base = storageUrl.replace(/\/+$/, '');
  return `${base}/${namespace}/${kind}/${name}/assets/mkdocs_likec4/${file}`;
}

// Scripts requested in this page, keyed by URL. A custom element can be
// defined only once, so a script is never added twice.
const scripts = new Map<string, Promise<void>>();

/**
 * Loads a script once per URL. A same-origin `<script src>` is required: the
 * backend CSP is `script-src 'self'`, which refuses `blob:` scripts. The entry
 * is removed on failure so that a later page can retry.
 */
export function loadScript(url: string): Promise<void> {
  const existing = scripts.get(url);
  if (existing) return existing;
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error(`Could not load ${url}`));
    };
    document.head.appendChild(script);
  });
  scripts.set(url, promise);
  promise.catch(() => scripts.delete(url));
  return promise;
}

/**
 * `<script>` errors carry no status code, so the request is repeated once to
 * find the cause. Returns the HTTP status, or `undefined` for a network error.
 */
export async function probeStatus(
  url: string,
  fetchFn: typeof fetch,
): Promise<number | undefined> {
  try {
    return (await fetchFn(url)).status;
  } catch {
    return undefined;
  }
}

/** The message shown in place of a view, from the status of the probe. */
export function failureMessage(status: number | undefined): string {
  return status === 401 || status === 403
    ? `LikeC4 views could not be loaded: access was refused (${status}).`
    : `LikeC4 views could not be loaded${status ? ` (${status})` : ''}.`;
}

/**
 * Sizes the element on the shape of its diagram, once LikeC4 has drawn it. A
 * wide view takes its own height; a tall view gets most of the window height,
 * as a short fixed height would shrink its labels. Retries for about 10 s.
 * Returns a function that cancels the pending retry.
 */
export function fitToView(el: HTMLElement): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const attempt = (count: number) => {
    const view = el.shadowRoot?.querySelector('.likec4-view');
    const [width, height] = view
      ? window.getComputedStyle(view).aspectRatio.split('/').map(Number)
      : [];
    if (width && height) {
      el.style.height = width >= height ? 'auto' : TALL_VIEW_HEIGHT;
    } else if (count < 100) {
      timer = setTimeout(() => attempt(count + 1), 100);
    }
  };
  attempt(0);
  return () => clearTimeout(timer);
}
