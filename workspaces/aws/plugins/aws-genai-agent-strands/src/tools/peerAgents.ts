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

import { FunctionTool, type Tool } from '@strands-agents/sdk';
import { PeerAgentToolInstance } from '@alithya-oss/backstage-plugins-aws-genai-node';

/**
 * Bridges peer agents to `query-agent-<name>` tools with one `query` input.
 *
 * @internal
 */
export function createPeerAgentTools(
  peerAgentTools: PeerAgentToolInstance[],
): Tool[] {
  return peerAgentTools.map(
    peer =>
      new FunctionTool({
        name: peer.getName(),
        description: peer.getDescription(),
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'The question to ask the agent',
            },
          },
          required: ['query'],
        },
        callback: async input => {
          const query = (input as { query?: unknown })?.query;
          if (typeof query !== 'string') {
            throw new Error('The query input must be a string');
          }
          return (await peer.invoke(query)) as any;
        },
      }),
  );
}
