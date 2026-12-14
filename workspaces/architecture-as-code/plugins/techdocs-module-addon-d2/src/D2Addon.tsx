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

import { useEffect, useState } from 'react';
import { appThemeApiRef, useApi } from '@backstage/core-plugin-api';
import {
  useShadowRoot,
  useShadowRootElements,
} from '@backstage/plugin-techdocs-react';
import { d2ThemeRules } from './d2Theme';

type Variant = 'light' | 'dark';

const STYLE_ATTRIBUTE = 'data-d2-addon';

// Sizing applies to the outer SVG that mkdocs-d2-plugin emits, which has a
// viewBox and no fixed size.
const layoutRules = [
  '.d2 > svg, .d2 > .d2-light > svg, .d2 > .d2-dark > svg { width: 100%; height: auto; max-width: 100%; }',
  '.d2 { max-width: 100%; }',
];

const stylesheet = [...layoutRules, ...d2ThemeRules].join('\n');

function useThemeVariant(): Variant {
  const appThemeApi = useApi(appThemeApiRef);
  const read = (): Variant => {
    const themes = appThemeApi.getInstalledThemes();
    const activeId = appThemeApi.getActiveThemeId();
    const active = themes.find(theme => theme.id === activeId);
    if (active) {
      return active.variant === 'dark' ? 'dark' : 'light';
    }
    // No explicit selection: the app follows the operating system preference.
    const prefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    return prefersDark ? 'dark' : 'light';
  };

  const [variant, setVariant] = useState<Variant>(read);
  useEffect(() => {
    setVariant(read());
    const subscription = appThemeApi.activeThemeId$().subscribe(() => {
      setVariant(read());
    });
    return () => subscription.unsubscribe();
    // `read` only depends on appThemeApi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appThemeApi]);
  return variant;
}

/**
 * TechDocs addon that restores the colours of D2 diagrams in the reader.
 *
 * The reader removes the `<style>` element of every inline SVG, which carries
 * the D2 theme. This addon adds the theme back for D2 themes 0 (light) and 200
 * (dark), follows the active Backstage theme, and sizes each diagram to the
 * content column. It renders nothing and only touches `.d2` containers that
 * hold an SVG.
 *
 * @public
 */
export const D2AddonContent = (): null => {
  const shadowRoot = useShadowRoot();
  const containers = useShadowRootElements<HTMLElement>(['.d2']);
  const variant = useThemeVariant();

  // Runs after every render: page navigation replaces the elements, and each
  // step is idempotent.
  useEffect(() => {
    const diagrams = containers.filter(el => el.querySelector('svg'));
    if (!shadowRoot || diagrams.length === 0) {
      return;
    }

    if (!shadowRoot.querySelector(`style[${STYLE_ATTRIBUTE}]`)) {
      const style = document.createElement('style');
      style.setAttribute(STYLE_ATTRIBUTE, '');
      style.textContent = stylesheet;
      shadowRoot.appendChild(style);
    }

    for (const diagram of diagrams) {
      const variants = diagram.querySelectorAll<HTMLElement>(
        ':scope > .d2-light, :scope > .d2-dark',
      );
      if (variants.length === 0) {
        diagram.setAttribute('data-d2-theme', variant);
        continue;
      }
      for (const el of variants) {
        const own: Variant = el.classList.contains('d2-dark')
          ? 'dark'
          : 'light';
        el.setAttribute('data-d2-theme', own);
        el.style.setProperty('display', own === variant ? 'block' : 'none');
      }
    }
  });

  return null;
};
