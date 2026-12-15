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

import { screen } from 'shadow-dom-testing-library';
import { waitFor } from '@testing-library/react';
import { appThemeApiRef } from '@backstage/core-plugin-api';
import { TechDocsAddonTester } from '@backstage/plugin-techdocs-addons-test-utils';
import { D2Addon } from './legacy';
import { fenceSingleHtml, fenceVariantsHtml, imageHtml } from './d2Fixtures';

function createThemeApi(initial: 'light' | 'dark') {
  let active = initial;
  const listeners = new Set<(id: string) => void>();
  const themes = ['light', 'dark'].map(id => ({
    id,
    title: id,
    variant: id,
    Provider: () => null,
  }));
  return {
    api: {
      getInstalledThemes: () => themes,
      getActiveThemeId: () => active,
      activeThemeId$: () => ({
        subscribe: (listener: (id: string) => void) => {
          listeners.add(listener);
          return { unsubscribe: () => listeners.delete(listener) };
        },
      }),
    },
    select(id: 'light' | 'dark') {
      active = id;
      listeners.forEach(listener => listener(id));
    },
  };
}

async function renderPage(
  html: string,
  theme: 'light' | 'dark',
  marker: string,
) {
  const themeApi = createThemeApi(theme);
  await TechDocsAddonTester.buildAddonsInTechDocs([<D2Addon />])
    .withApis([[appThemeApiRef, themeApi.api as any]])
    .withDom(
      <html lang="en">
        <head />
        <body dangerouslySetInnerHTML={{ __html: html }} />
      </html>,
    )
    .renderWithEffects();
  const [match] = await screen.findAllByShadowText(marker);
  const root = match.getRootNode() as ShadowRoot;
  return { root, themeApi };
}

const addonStyles = (root: ShadowRoot) =>
  root.querySelectorAll('style[data-d2-addon]');

describe('D2 addon', () => {
  beforeAll(() => {
    // jsdom does not implement scrollIntoView, which the reader page calls.
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
  });

  it('restores the theme that the reader removed and picks the matching variant', async () => {
    const { root, themeApi } = await renderPage(
      fenceVariantsHtml,
      'light',
      'request',
    );
    const light = root.querySelector<HTMLElement>('.d2-light')!;
    const dark = root.querySelector<HTMLElement>('.d2-dark')!;

    // The reader removed every <style> inside the SVGs.
    expect(root.querySelectorAll('.d2 svg style')).toHaveLength(0);
    await waitFor(() => expect(addonStyles(root)).toHaveLength(1));

    const css = addonStyles(root)[0].textContent!;
    expect(css).toContain('[data-d2-theme="light"] .fill-N1{fill:#0A0F25;}');
    expect(css).toContain('[data-d2-theme="dark"] .fill-N7{fill:#1E1E2E;}');
    expect(css).toContain('.d2 > svg');

    expect(light).toHaveAttribute('data-d2-theme', 'light');
    expect(dark).toHaveAttribute('data-d2-theme', 'dark');
    expect(light.style.display).toBe('block');
    expect(dark.style.display).toBe('none');

    // Theme switch: no reload, same elements, still a single stylesheet.
    themeApi.select('dark');
    await waitFor(() => expect(dark.style.display).toBe('block'));
    expect(light.style.display).toBe('none');
    expect(root.querySelector('.d2-light')).toBe(light);
    expect(addonStyles(root)).toHaveLength(1);
  });

  it('themes a single-variant fence and an image reference with the active theme', async () => {
    const single = await renderPage(fenceSingleHtml, 'dark', 'request');
    const diagram = single.root.querySelector<HTMLElement>('.d2')!;
    await waitFor(() =>
      expect(diagram).toHaveAttribute('data-d2-theme', 'dark'),
    );
    single.themeApi.select('light');
    await waitFor(() =>
      expect(diagram).toHaveAttribute('data-d2-theme', 'light'),
    );
    expect(diagram.querySelector('svg')).not.toBeNull();
  });

  it('renders the diagram of an image reference', async () => {
    const { root } = await renderPage(imageHtml, 'light', 'reads');
    await waitFor(() => expect(addonStyles(root)).toHaveLength(1));
    expect(root.querySelectorAll('.d2 svg').length).toBeGreaterThan(0);
    expect(root.querySelector('img')).toBeNull();
  });

  it('does not touch pages without D2 or empty D2 containers', async () => {
    const plain = await renderPage('<p>Just text</p>', 'light', 'Just text');
    const before = plain.root.innerHTML;
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(addonStyles(plain.root)).toHaveLength(0);
    expect(plain.root.innerHTML).toBe(before);
  });

  it('leaves an empty D2 container without a frame', async () => {
    const { root } = await renderPage(
      `<div class="d2" id="empty"></div>${fenceSingleHtml}`,
      'light',
      'request',
    );
    await waitFor(() => expect(addonStyles(root)).toHaveLength(1));
    const empty = root.querySelector('#empty')!;
    expect(empty).not.toHaveAttribute('data-d2-theme');
    expect(empty.getAttribute('style')).toBeNull();
  });
});
