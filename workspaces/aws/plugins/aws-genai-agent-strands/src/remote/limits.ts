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

import { AgentConfig } from '@alithya-oss/backstage-plugins-aws-genai-node';
import { StrandsConfigError, StrandsAgentConfig } from '../config';

/**
 * Refuses the settings an agent running on AgentCore Runtime cannot honour:
 * it owns its state and its tools. The error names the offending key.
 *
 * @internal
 */
export function assertRemoteLimits(
  agentConfig: Pick<
    AgentConfig,
    'name' | 'tools' | 'actions' | 'actionFilter' | 'peerAgents'
  >,
  config: StrandsAgentConfig,
): void {
  const { name } = agentConfig;
  if (config.runtime.type !== 'agentcore') {
    return;
  }
  const refuse = (key: string): never => {
    throw new StrandsConfigError(
      name,
      key,
      'is not allowed when strands.runtime.type is agentcore',
    );
  };
  // `strands.state` is refused by the configuration reader.
  if (agentConfig.tools.length > 0 || agentConfig.actionFilter) {
    refuse('tools');
  }
  if (agentConfig.actions.length > 0) {
    refuse('actions');
  }
  if (agentConfig.peerAgents.length > 0) {
    refuse('peerAgents');
  }
}
