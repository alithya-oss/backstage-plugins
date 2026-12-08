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

import { Config } from '@backstage/config';
import {
  LangGraphAgentApprovalConfig,
  LangGraphAgentBedrockConfig,
  LangGraphAgentConfig,
  LangGraphAgentLangFuseConfig,
  LangGraphAgentOllamaConfig,
  LangGraphAgentOpenAIConfig,
  LangGraphAgentReasoningConfig,
  LangGraphReasoningEffort,
  SharedLangGraphAgentConfig,
} from './types';

export function readSharedLangGraphAgentConfig(
  rootConfig: Config,
): SharedLangGraphAgentConfig {
  const config = rootConfig.getOptionalConfig('genai.langgraph');

  let langfuseAgentConfig: LangGraphAgentLangFuseConfig | undefined;

  if (config) {
    const langfuseConfig = config.getOptionalConfig('langfuse');

    if (langfuseConfig) {
      langfuseAgentConfig = {
        baseUrl: langfuseConfig.getString('baseUrl'),
        publicKey: langfuseConfig.getString('publicKey'),
        secretKey: langfuseConfig.getString('secretKey'),
        flushAt: langfuseConfig.getOptionalNumber('flushAt'),
      };
    }
  }

  return {
    memory: config?.getOptionalString('memory') ?? 'in-memory',
    recursionLimit: config?.getOptionalNumber('recursionLimit') ?? 25,
    langfuse: langfuseAgentConfig,
  };
}

export function readLangGraphAgentConfig(
  agentConfig: Config,
): LangGraphAgentConfig {
  const config = agentConfig.getConfig('langgraph');

  const result: LangGraphAgentConfig = {
    messagesMaxTokens: config.getNumber('messagesMaxTokens'),
    maxTokens: config.getOptionalNumber('maxTokens'),
    temperature: config.getOptionalNumber('temperature'),
    topP: config.getOptionalNumber('topP'),
    reasoning: readLangGraphAgentReasoningConfig(config),
    approval: readApprovalConfig(agentConfig),
    bedrock: readLangGraphAgentBedrockConfig(config),
    openai: readLangGraphAgentOpenAIConfig(config),
    ollama: readLangGraphAgentOllamaConfig(config),
  };
  validateReasoningConfig(result);
  return result;
}

export const DEFAULT_APPROVAL_TIMEOUT_MINUTES = 30;
/**
 * Reads `tools.approval` of an agent. `tools` is a list for agents that only
 * use toolkit tools, and has no approval setting then.
 */
export function readApprovalConfig(
  agentConfig: Config,
): LangGraphAgentApprovalConfig {
  const tools = agentConfig.getOptional('tools');
  const config =
    tools !== undefined && !Array.isArray(tools)
      ? agentConfig.getOptionalConfig('tools.approval')
      : undefined;
  const destructive = config?.getOptionalString('destructive') ?? 'require';
  if (destructive !== 'require' && destructive !== 'skip') {
    throw new Error(
      `tools.approval.destructive must be 'require' or 'skip', got '${destructive}'`,
    );
  }
  const timeoutMinutes =
    config?.getOptionalNumber('timeoutMinutes') ??
    DEFAULT_APPROVAL_TIMEOUT_MINUTES;
  if (!Number.isFinite(timeoutMinutes) || timeoutMinutes <= 0) {
    throw new Error('tools.approval.timeoutMinutes must be greater than 0');
  }
  return {
    required: config?.getOptionalStringArray('required') ?? [],
    destructive,
    timeoutMinutes,
  };
}
const MIN_BUDGET_TOKENS = 1024;
export const DEFAULT_BUDGET_TOKENS = 4000;
const EFFORTS: readonly LangGraphReasoningEffort[] = ['low', 'medium', 'high'];

export function readLangGraphAgentReasoningConfig(
  agentConfig: Config,
): LangGraphAgentReasoningConfig | undefined {
  const config = agentConfig.getOptionalConfig('reasoning');
  if (!config) {
    return undefined;
  }
  const effort = config.getOptionalString('effort');
  if (effort !== undefined && !EFFORTS.includes(effort as any)) {
    throw new Error(
      `reasoning.effort must be one of ${EFFORTS.join(', ')}, got '${effort}'`,
    );
  }
  return {
    enabled: config.getOptionalBoolean('enabled') ?? false,
    budgetTokens: config.getOptionalNumber('budgetTokens'),
    effort: effort as LangGraphReasoningEffort | undefined,
  };
}

/**
 * Rejects a reasoning setup the model provider cannot honour, so the agent
 * fails at startup with a clear message instead of at the first request.
 */
export function validateReasoningConfig(config: LangGraphAgentConfig) {
  const reasoning = config.reasoning;
  if (!reasoning?.enabled) {
    return;
  }
  const { bedrock, openai, ollama } = config;
  if (bedrock) {
    if (!/anthropic|claude/i.test(bedrock.modelId)) {
      throw new Error(
        `reasoning is only supported for Claude models on Amazon Bedrock, not '${bedrock.modelId}'`,
      );
    }
    if (reasoning.effort) {
      throw new Error(
        'reasoning.effort is not supported on Amazon Bedrock, use reasoning.budgetTokens',
      );
    }
    const budget = reasoning.budgetTokens ?? DEFAULT_BUDGET_TOKENS;
    if (budget < MIN_BUDGET_TOKENS) {
      throw new Error(
        `reasoning.budgetTokens must be at least ${MIN_BUDGET_TOKENS}`,
      );
    }
    if (config.maxTokens === undefined || config.maxTokens <= budget) {
      throw new Error(
        `maxTokens must be set and greater than reasoning.budgetTokens (${budget}) when reasoning is enabled`,
      );
    }
    if (config.temperature !== undefined && config.temperature !== 1) {
      throw new Error(
        'temperature must be 1, or left unset, when reasoning is enabled on Amazon Bedrock',
      );
    }
    if (config.topP !== undefined && config.topP < 0.95) {
      throw new Error(
        'topP must be at least 0.95, or left unset, when reasoning is enabled on Amazon Bedrock',
      );
    }
  } else if (openai) {
    if (reasoning.budgetTokens !== undefined) {
      throw new Error(
        'reasoning.budgetTokens is not supported for OpenAI, use reasoning.effort',
      );
    }
  } else if (ollama) {
    if (reasoning.budgetTokens !== undefined || reasoning.effort) {
      throw new Error(
        'reasoning.budgetTokens and reasoning.effort are not supported for Ollama',
      );
    }
  }
}

export function readLangGraphAgentBedrockConfig(
  agentConfig: Config,
): LangGraphAgentBedrockConfig | undefined {
  if (!agentConfig.has('bedrock')) {
    return undefined;
  }

  const config = agentConfig.getConfig('bedrock');

  return {
    modelId: config.getString('modelId'),
    region: config.getString('region'),
    profile: config.getOptionalString('profile'),
  };
}

export function readLangGraphAgentOpenAIConfig(
  agentConfig: Config,
): LangGraphAgentOpenAIConfig | undefined {
  if (!agentConfig.has('openai')) {
    return undefined;
  }

  const config = agentConfig.getConfig('openai');

  return {
    apiKey: config.getString('apiKey'),
    modelName: config.getOptionalString('modelName'),
    baseUrl: config.getOptionalString('baseUrl'),
  };
}

export function readLangGraphAgentOllamaConfig(
  agentConfig: Config,
): LangGraphAgentOllamaConfig | undefined {
  if (!agentConfig.has('ollama')) {
    return undefined;
  }

  const config = agentConfig.getConfig('ollama');

  return {
    model: config.getString('model'),
    baseUrl: config.getString('baseUrl'),
  };
}
