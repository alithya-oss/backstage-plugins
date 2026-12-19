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

import { ActionsServiceAction } from '@backstage/backend-plugin-api/alpha';
import { StrandsApprovalConfig } from '../config';

function globToRegExp(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`);
}

/**
 * Whether a call of `action` needs the user's approval: it matches one of the
 * configured globs, or it is destructive and destructive actions are gated.
 *
 * @internal
 */
export function requiresApproval(
  action: Pick<ActionsServiceAction, 'id' | 'attributes'>,
  config: StrandsApprovalConfig,
): boolean {
  if (config.required.some(pattern => globToRegExp(pattern).test(action.id))) {
    return true;
  }
  return config.destructive === 'require' && action.attributes.destructive;
}
