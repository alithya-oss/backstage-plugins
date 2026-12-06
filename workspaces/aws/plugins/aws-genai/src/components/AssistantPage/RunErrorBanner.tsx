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

import { Alert } from '@backstage/ui';
import type { AssistantThreadError } from './assistantThreadTypes';

/**
 * Presents the failure of the last run as page state, above the composer. It
 * is never part of an assistant turn: the interrupted turn stays in the thread
 * and this banner says why the run stopped.
 */
export const RunErrorBanner = ({ error }: { error: AssistantThreadError }) => (
  <Alert
    role="alert"
    status="danger"
    icon
    title={
      error.kind === 'transport'
        ? 'The chat service is unavailable'
        : 'The agent reported a failure'
    }
    description={error.message}
  />
);
