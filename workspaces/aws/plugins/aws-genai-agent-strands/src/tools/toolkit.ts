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
import type { ToolInterface } from '@langchain/core/tools';
import { toJsonSchema } from '@langchain/core/utils/json_schema';
import {
  BackstageCredentials,
  LoggerService,
} from '@backstage/backend-plugin-api';

/**
 * Converts LangChain toolkit tools to Strands tools. The call shape is the one
 * the LangGraph module uses, so credentials reach the tool through
 * `configurable.credentials`.
 *
 * A tool whose schema cannot be converted is skipped and logged with its name
 * and the reason.
 *
 * @internal
 */
export function createToolkitTools(options: {
  tools: ToolInterface[];
  credentials: BackstageCredentials;
  logger: LoggerService;
}): Tool[] {
  const { tools, credentials, logger } = options;
  const converted: Tool[] = [];
  for (const source of tools) {
    let inputSchema: Record<string, unknown>;
    try {
      inputSchema = toJsonSchema(source.schema as any) as Record<
        string,
        unknown
      >;
      if (inputSchema?.type !== 'object') {
        throw new Error('the input schema is not an object schema');
      }
    } catch (error) {
      logger.warn(
        `Skipping toolkit tool '${source.name}': ${(error as Error).message}`,
      );
      continue;
    }
    converted.push(
      new FunctionTool({
        name: source.name,
        description: source.description,
        inputSchema: inputSchema as any,
        callback: async (input, context) => {
          const output = await source.invoke(input as any, {
            configurable: { credentials },
            signal: context?.cancelSignal,
          });
          return output as any;
        },
      }),
    );
  }
  return converted;
}
