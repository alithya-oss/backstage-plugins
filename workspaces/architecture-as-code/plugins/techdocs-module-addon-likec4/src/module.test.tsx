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

import { configApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { techdocsStorageApiRef } from '@backstage/plugin-techdocs-react';
import { TechDocsAddonTester } from '@backstage/plugin-techdocs-addons-test-utils';
import { cleanup } from '@testing-library/react';
import { mockApis } from '@backstage/frontend-test-utils';
import { screen } from 'shadow-dom-testing-library';
import { techDocsLikeC4AddonModule } from './index';
import { LikeC4Addon } from './legacy';

const STORAGE = 'https://backstage.example.com/api/techdocs/static/docs';
// The tester's catalog only knows the entity `docs`, so each test uses its own
// project to get its own script URL (the loader remembers URLs for the page).
const scriptUrl = (project?: string) =>
  `${STORAGE}/default/component/docs/assets/mkdocs_likec4/${
    project ? `likec4_views_${project}.js` : 'likec4_views.js'
  }`;

// Without these two reader settings the sanitizer removes the custom elements.
const config = mockApis.config({
  data: {
    techdocs: {
      sanitizer: {
        allowedCustomElementTagNameRegExp: '^[a-z0-9-]+-view$',
        allowedCustomElementAttributeNameRegExp: '^view-id$',
      },
    },
  },
});
const fetchMock = jest.fn();
// The reader itself fetches through the same API (cookie, styles): answer
// those, and let each test decide the answer for the script URL.
const readerResponse = {
  ok: true,
  status: 200,
  json: async () => ({
    expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  }),
  text: async () => '',
};
let scriptProbe: () => Promise<unknown>;
const probes = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).includes('mkdocs_likec4'));
let scriptUrls: string[];
let consoleError: jest.SpyInstance;
let scriptOutcome: 'load' | 'error';

const renderBody = (body: string) => {
  const html = `<html><body><p>PAGE_TEXT</p>${body}</body></html>`;
  // Replaces the tester's storage API, so it must implement what the reader
  // uses, including the page HTML.
  const storageApi = {
    getStorageUrl: async () => STORAGE,
    getApiOrigin: async () => 'https://backstage.example.com/api/techdocs',
    getBaseUrl: async () => `${STORAGE}/default/component/docs/`,
    getEntityDocs: async () => html,
    syncEntityDocs: async () => 'cached' as const,
  };
  return TechDocsAddonTester.buildAddonsInTechDocs([<LikeC4Addon />])
    .withApis([
      [techdocsStorageApiRef, storageApi],
      [fetchApiRef, { fetch: fetchMock }],
      [configApiRef, config],
    ])
    .withDom(<body />)
    .renderWithEffects();
};

const render = (...views: Array<[string, string]>) =>
  renderBody(
    views.map(([tag, id]) => `<${tag} view-id="${id}"></${tag}>`).join(''),
  );

const shadowQuery = <T extends Element>(selector: string) =>
  Array.from(document.querySelectorAll('*')).flatMap(host =>
    Array.from(host.shadowRoot?.querySelectorAll<T>(selector) ?? []),
  );

const shadowViews = () =>
  Array.from(document.querySelectorAll('*')).flatMap(host =>
    Array.from(
      host.shadowRoot?.querySelectorAll<HTMLElement>('[view-id]') ?? [],
    ),
  );

beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  // jsdom does not load scripts: record the ones that are added and settle
  // them with the outcome chosen by the test.
  const append = document.head.appendChild.bind(document.head);
  jest.spyOn(document.head, 'appendChild').mockImplementation(node => {
    if (!(node instanceof HTMLScriptElement)) return append(node);
    scriptUrls.push(node.src);
    setTimeout(() => {
      const handler = scriptOutcome === 'load' ? node.onload : node.onerror;
      handler?.call(node, new Event(scriptOutcome));
    }, 0);
    return node;
  });
});

beforeEach(() => {
  scriptUrls = [];
  scriptOutcome = 'load';
  scriptProbe = async () => ({ ...readerResponse, status: 200 });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) =>
    String(url).includes('mkdocs_likec4') ? scriptProbe() : readerResponse,
  );
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
});

describe('LikeC4 addon', () => {
  it('is a frontend module for the techdocs plugin', () => {
    expect(techDocsLikeC4AddonModule.$$type).toBe('@backstage/FrontendModule');
    expect(techDocsLikeC4AddonModule.pluginId).toBe('techdocs');
  });

  it('loads the script once per site and sizes the views', async () => {
    await render(['likec4-view', 'index'], ['likec4-view', 'detail']);

    expect(await screen.findByShadowText('PAGE_TEXT')).toBeInTheDocument();
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(scriptUrls).toEqual([scriptUrl()]);
    const views = shadowViews();
    expect(views).toHaveLength(2);
    views.forEach(element => {
      expect(element.style.display).toBe('block');
      expect(element.style.width).toBe('100%');
    });
    expect(probes()).toHaveLength(0);

    // Navigating inside the same site does not define the script twice.
    cleanup();
    await render(['likec4-view', 'other']);
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(scriptUrls).toEqual([scriptUrl()]);
  });

  it('makes no request without views and ignores invalid tags', async () => {
    await render();
    cleanup();
    await render(['div', 'x'], ['9bad-view', 'x'], ['bad.name-view', 'x']);
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(scriptUrls).toEqual([]);
    expect(probes()).toHaveLength(0);
  });

  it('loads one script per project', async () => {
    await render(['shop-view', 'a'], ['shop-view', 'b'], ['crm-view', 'c']);
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(scriptUrls.sort()).toEqual(
      [scriptUrl('crm'), scriptUrl('shop')].sort(),
    );
  });

  it('shows a message when the script is missing, keeps the page, and retries', async () => {
    scriptOutcome = 'error';
    scriptProbe = async () => ({ status: 404 });
    await render(['retry-view', 'index']);

    expect(
      await screen.findByShadowText(/could not be loaded \(404\)/),
    ).toBeInTheDocument();
    expect(screen.getByShadowText('PAGE_TEXT')).toBeInTheDocument();
    expect(consoleError).toHaveBeenCalled();

    // The failed URL is not cached: a later page requests it again.
    scriptOutcome = 'load';
    cleanup();
    await render(['retry-view', 'index']);
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(scriptUrls).toEqual([scriptUrl('retry'), scriptUrl('retry')]);
  });

  it.each([401, 403])('says access was refused on %s', async status => {
    scriptOutcome = 'error';
    scriptProbe = async () => ({ status });
    await render([`denied${status}-view`, 'index']);

    expect(
      await screen.findByShadowText(/access was refused/),
    ).toBeInTheDocument();
    expect(screen.getByShadowText('PAGE_TEXT')).toBeInTheDocument();
  });

  it('reports a network error when the probe fails too', async () => {
    scriptOutcome = 'error';
    scriptProbe = async () => {
      throw new Error('offline');
    };
    await render(['offline-view', 'index']);

    expect(
      await screen.findByShadowText('LikeC4 views could not be loaded.'),
    ).toBeInTheDocument();
  });

  it('frames the full viewer from the docs site and rejects unsafe paths', async () => {
    const viewerUrl = `${STORAGE}/default/component/docs/architecture/viewer/index.html`;
    fetchMock.mockImplementation(async (url: string) =>
      url === viewerUrl
        ? {
            ok: true,
            status: 200,
            text: async () =>
              '<script type="module" crossorigin src="./assets/index.js"></script>' +
              '<link rel="stylesheet" href="./assets/style.css">',
          }
        : readerResponse,
    );
    await renderBody(
      '<div data-likec4-viewer="architecture/viewer/index.html" data-likec4-title="Model viewer"></div>' +
        '<div data-likec4-viewer="../secret/index.html"></div>' +
        '<div data-likec4-viewer="https://evil.example.com/x.html"></div>',
    );
    expect(await screen.findByShadowTitle('Model viewer')).toBeInTheDocument();
    const frames = shadowQuery<HTMLIFrameElement>('iframe');
    expect(frames).toHaveLength(1);
    const [frame] = frames;
    expect(frame.getAttribute('sandbox')).toBe(
      'allow-scripts allow-same-origin',
    );
    const dir = `${STORAGE}/default/component/docs/architecture/viewer/`;
    expect(frame.srcdoc).toContain(`src="${dir}assets/index.js"`);
    expect(frame.srcdoc).toContain(`href="${dir}assets/style.css"`);
    expect(frame.srcdoc).toContain('crossorigin="use-credentials"');
    const viewerCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('.html'),
    );
    expect(viewerCalls).toEqual([[viewerUrl]]);
    expect(scriptUrls).toEqual([]);
  });

  it('shows a message when the viewer is missing', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).endsWith('viewer/index.html')
        ? { ok: false, status: 404, text: async () => '' }
        : readerResponse,
    );
    await renderBody(
      '<div data-likec4-viewer="architecture/viewer/index.html"></div>',
    );
    expect(
      await screen.findByShadowText('LikeC4 viewer could not be loaded (404).'),
    ).toBeInTheDocument();
    expect(screen.getByShadowText('PAGE_TEXT')).toBeInTheDocument();
  });
});
