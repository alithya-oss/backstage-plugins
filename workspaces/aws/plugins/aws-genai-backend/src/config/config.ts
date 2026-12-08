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

import {
  AgentActionFilter,
  AgentConfig,
  GenAIConfig,
} from '@alithya-oss/backstage-plugins-aws-genai-node';
import { Config } from '@backstage/config';
import {
  DEFAULT_MAX_REASONING_CHARS,
  DEFAULT_MAX_TOOL_OUTPUT_BYTES,
} from '../service/limits';

/**
 * A Backstage search index and the registry actions that read it.
 */
export interface SearchIndexConfig {
  type: string;
  title: string;
  actions: string[];
}

/**
 * The indexes the built-in search actions cover, used when
 * `genai.search.indexes` is not configured.
 */
export const DEFAULT_SEARCH_INDEXES: readonly SearchIndexConfig[] = [
  {
    type: 'software-catalog',
    title: 'Software Catalog',
    actions: ['search-catalog'],
  },
  {
    type: 'techdocs',
    title: 'TechDocs',
    actions: ['search-techdocs', 'read-techdocs'],
  },
];

function getRootConfig(config: Config) {
  return config.getOptionalConfig('genai');
}

export function readConfig(config: Config): GenAIConfig {
  const rootConfig = getRootConfig(config);

  if (!rootConfig) {
    return {
      registerCoreActions: false,
    };
  }

  return {
    registerCoreActions:
      rootConfig.getOptionalBoolean('registerCoreActions') || false,
  };
}

/**
 * Annotation keys of an entity that may be shown to the model when the
 * assistant is opened from an entity page. Defaults to none.
 */
export function readChatContextAnnotations(config: Config): string[] {
  return (
    getRootConfig(config)?.getOptionalStringArray(
      'chatModal.contextAnnotations',
    ) ?? []
  );
}

/** Size limits for what a run streams and stores. */
export interface ChatLimits {
  maxToolOutputBytes: number;
  maxReasoningChars: number;
}

/**
 * Reads `genai.chat.maxToolOutputBytes` and `genai.chat.maxReasoningChars`,
 * which must be positive whole numbers.
 */
export function readChatLimits(config: Config): ChatLimits {
  const read = (key: string, fallback: number) => {
    const value = getRootConfig(config)?.getOptionalNumber(`chat.${key}`);
    if (value === undefined) {
      return fallback;
    }
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(`genai.chat.${key} must be a positive whole number`);
    }
    return value;
  };
  return {
    maxToolOutputBytes: read(
      'maxToolOutputBytes',
      DEFAULT_MAX_TOOL_OUTPUT_BYTES,
    ),
    maxReasoningChars: read('maxReasoningChars', DEFAULT_MAX_REASONING_CHARS),
  };
}

export function readAgentsConfig(rootConfig: Config): AgentConfig[] {
  const genaiConfig = getRootConfig(rootConfig);

  if (!genaiConfig) {
    return [];
  }

  const agentsConfig = genaiConfig.getOptionalConfig('agents');

  if (!agentsConfig) {
    return [];
  }

  const result: AgentConfig[] = [];

  for (const agentName of agentsConfig.keys()) {
    result.push(readAgentConfig(agentName, agentsConfig.getConfig(agentName)));
  }

  return result;
}

export function readAgentConfig(
  agentName: string,
  config: Config,
): AgentConfig {
  // `tools` is either the list of built-in toolkit tools or, as an object, the
  // filter over the actions registry.
  const toolsValue = config.getOptional('tools');
  const filterConfig =
    toolsValue !== undefined && !Array.isArray(toolsValue)
      ? config.getConfig('tools')
      : undefined;
  return {
    name: agentName,
    description: config.getString('description'),
    prompt: config.getString('prompt'),
    type: config.getOptionalString('type'),
    tools: filterConfig ? [] : config.getOptionalStringArray('tools') || [],
    ...(filterConfig && { actionFilter: readActionFilter(filterConfig) }),
    actions: config.getOptionalStringArray('actions') || [],
    peerAgents: config.getOptionalStringArray('peerAgents') || [],
    config,
  };
}

function readActionFilter(config: Config): AgentActionFilter {
  const attributes = config.getOptionalConfig('attributes');
  const readOnly = attributes?.getOptionalBoolean('readOnly');
  const destructive = attributes?.getOptionalBoolean('destructive');
  const idempotent = attributes?.getOptionalBoolean('idempotent');
  return {
    include: config.getOptionalStringArray('include'),
    exclude: config.getOptionalStringArray('exclude'),
    ...(attributes && {
      attributes: {
        ...(readOnly !== undefined && { readOnly }),
        ...(destructive !== undefined && { destructive }),
        ...(idempotent !== undefined && { idempotent }),
      },
    }),
  };
}

export function readSearchIndexes(rootConfig: Config): SearchIndexConfig[] {
  const indexes =
    getRootConfig(rootConfig)?.getOptionalConfigArray('search.indexes');

  if (!indexes) {
    return DEFAULT_SEARCH_INDEXES.map(index => ({
      ...index,
      actions: [...index.actions],
    }));
  }

  return indexes.map(index => {
    const type = index.getString('type');

    return {
      type,
      title: index.getOptionalString('title') ?? type,
      actions: index.getOptionalStringArray('actions') ?? [],
    };
  });
}
