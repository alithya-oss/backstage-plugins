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
import { Badge } from '@backstage/ui';
import { MODEL_STATUS_LABEL } from './ModelStatusCard';
import type { ModelStatusState } from './useAgentCatalogs';

/**
 * A read-only chip with the status of the model, for the header of the chat
 * modal. It renders nothing while the status loads or when it is unavailable.
 */
export const ModelStatusChip = ({ model }: { model: ModelStatusState }) => {
  const { status } = model;
  if (!status) {
    return null;
  }
  return <Badge>{MODEL_STATUS_LABEL[status.status] ?? status.status}</Badge>;
};
