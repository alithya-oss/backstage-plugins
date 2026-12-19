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

import { useEffect } from 'react';
import { configApiRef, fetchApiRef, useApi } from '@backstage/core-plugin-api';
import {
  techdocsStorageApiRef,
  toLowercaseEntityRefMaybe,
  useShadowRootElements,
  useTechDocsReaderPage,
} from '@backstage/plugin-techdocs-react';
import {
  buildScriptUrl,
  failureMessage,
  fitToView,
  groupViewElements,
  loadScript,
  probeStatus,
} from './lib/views';
import { buildSiteUrl, mountViewer } from './lib/viewer';

/**
 * TechDocs addon that renders the LikeC4 views built by `mkdocs-likec4`.
 *
 * It loads the web component script of the current site once, sizes the views,
 * and shows a message in place of the views when the script cannot be loaded.
 * It also replaces each `data-likec4-viewer` placeholder with a frame on the
 * full LikeC4 viewer published in the site. It makes no request on a page
 * without views or viewers.
 *
 * @public
 */
export const LikeC4AddonContent = (): null => {
  const elements = useShadowRootElements(['[view-id]']);
  const viewers = useShadowRootElements(['[data-likec4-viewer]']);
  const { entityRef } = useTechDocsReaderPage();
  const storageApi = useApi(techdocsStorageApiRef);
  const fetchApi = useApi(fetchApiRef);
  const configApi = useApi(configApiRef);

  useEffect(() => {
    const groups = groupViewElements(elements);
    if (!groups.length) return undefined;

    let cancelled = false;
    const cancelFits: Array<() => void> = [];

    const show = async () => {
      const storageUrl = await storageApi.getStorageUrl();
      const ref = toLowercaseEntityRefMaybe(entityRef, configApi);
      await Promise.all(
        groups.map(async ({ project, elements: views }) => {
          const url = buildScriptUrl(storageUrl, ref, project);
          try {
            await loadScript(url);
            if (cancelled) return;
            views.forEach(view => {
              view.style.display = 'block';
              view.style.width = '100%';
              cancelFits.push(fitToView(view));
            });
          } catch (error) {
            const status = await probeStatus(url, input =>
              fetchApi.fetch(input),
            );
            // eslint-disable-next-line no-console
            console.error(
              `LikeC4 script request failed (${
                status ?? 'network error'
              }): ${url}`,
              error,
            );
            if (cancelled) return;
            views.forEach(view => {
              view.textContent = failureMessage(status);
            });
          }
        }),
      );
    };

    // A failure here must never break the rest of the page.
    show().catch(error => {
      // eslint-disable-next-line no-console
      console.error('LikeC4 addon failed', error);
    });

    return () => {
      cancelled = true;
      cancelFits.forEach(cancel => cancel());
    };
  }, [elements, entityRef, storageApi, fetchApi, configApi]);

  useEffect(() => {
    if (!viewers.length) return;
    const show = async () => {
      const storageUrl = await storageApi.getStorageUrl();
      const ref = toLowercaseEntityRefMaybe(entityRef, configApi);
      const siteUrl = buildSiteUrl(storageUrl, ref);
      await Promise.all(
        viewers.map(viewer =>
          mountViewer(viewer, siteUrl, input => fetchApi.fetch(input)).catch(
            error => {
              // eslint-disable-next-line no-console
              console.error('LikeC4 viewer failed', error);
            },
          ),
        ),
      );
    };
    // A failure here must never break the rest of the page.
    show().catch(error => {
      // eslint-disable-next-line no-console
      console.error('LikeC4 addon failed', error);
    });
  }, [viewers, entityRef, storageApi, fetchApi, configApi]);

  return null;
};
