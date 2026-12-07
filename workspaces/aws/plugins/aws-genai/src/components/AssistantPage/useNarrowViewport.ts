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

/**
 * Width under which the sidebar starts collapsed and floats when opened. Keep in step
 * with the media query of `AssistantPage.module.css`, which cannot read it.
 */
export const NARROW_QUERY = '(max-width: 900px)';

/** Whether the viewport is under the page's narrow breakpoint. */
export function useNarrowViewport(): boolean {
  const query = () =>
    typeof window.matchMedia === 'function'
      ? window.matchMedia(NARROW_QUERY)
      : undefined;
  const [narrow, setNarrow] = useState(() => query()?.matches ?? false);

  useEffect(() => {
    const list = query();
    if (!list) {
      return undefined;
    }
    const update = () => setNarrow(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, []);

  return narrow;
}
