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
import { useApi, configApiRef } from '@backstage/core-plugin-api';

/**
 * The address to link a source or a result to: an `http(s)` URL as it is, a
 * path relative to the app under the app's base path, and nothing for any other
 * scheme, which is shown as text.
 */
export function useLinkHref(url: string | undefined): string | undefined {
  const config = useApi(configApiRef);
  if (!url) {
    return undefined;
  }
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  if (/^\/(?!\/)/.test(url)) {
    const base = config.getOptionalString('app.baseUrl');
    let prefix = '';
    try {
      prefix = base ? new URL(base).pathname.replace(/\/$/, '') : '';
    } catch {
      prefix = '';
    }
    return `${prefix}${url}`;
  }
  return undefined;
}
