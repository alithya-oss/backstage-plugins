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

import { StrandsStateConfig } from '../config';

/** What an agent needs from its snapshot storage. @internal */
export type StateCapability = 'list' | 'load' | 'interrupts';

/** The capabilities each supported storage declares. @internal */
export const STATE_CAPABILITIES: Record<
  'database' | 's3' | 'file',
  readonly StateCapability[]
> = {
  database: ['list', 'load', 'interrupts'],
  s3: ['list', 'load', 'interrupts'],
  file: ['list', 'load', 'interrupts'],
};

const REQUIRED: readonly StateCapability[] = ['list', 'load', 'interrupts'];

/**
 * Fails, naming the capability, when the agent's state backend cannot back
 * approval and branching.
 *
 * @internal
 */
export function assertStateCapabilities(
  agent: string,
  state: StrandsStateConfig,
): void {
  const storage = state.type === 'database' ? 'database' : state.storage.type;
  // The SDK keys session manager storage on the agent id, and refuses others.
  if (state.type === 'session-manager' && !/^[a-z0-9_-]+$/.test(agent)) {
    throw new Error(
      `Agent '${agent}': the '${storage}' state storage needs an agent name of lowercase letters, numbers, hyphens and underscores`,
    );
  }
  const declared = STATE_CAPABILITIES[storage];
  const missing = REQUIRED.find(capability => !declared?.includes(capability));
  if (missing) {
    throw new Error(
      `Agent '${agent}': the '${storage}' state storage cannot provide '${missing}', which approval and branching need`,
    );
  }
}
