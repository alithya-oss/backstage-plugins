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

export interface SharedLangGraphAgentConfig {
  memory: string;
  recursionLimit: number;
  langfuse?: LangGraphAgentLangFuseConfig;
}

export interface LangGraphAgentLangFuseConfig {
  baseUrl: string;
  publicKey: string;
  secretKey: string;
  flushAt?: number;
}

export interface LangGraphAgentConfig {
  messagesMaxTokens: number;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  reasoning?: LangGraphAgentReasoningConfig;
  approval?: LangGraphAgentApprovalConfig;
  bedrock?: LangGraphAgentBedrockConfig;
  openai?: LangGraphAgentOpenAIConfig;
  ollama?: LangGraphAgentOllamaConfig;
}

export interface LangGraphAgentBedrockConfig {
  region: string;
  modelId: string;
  profile?: string;
}

export interface LangGraphAgentOpenAIConfig {
  apiKey: string;
  modelName?: string;
  baseUrl?: string;
}

export interface LangGraphAgentOllamaConfig {
  model: string;
  baseUrl: string;
}

export type LangGraphReasoningEffort = 'low' | 'medium' | 'high';

export interface LangGraphAgentReasoningConfig {
  enabled: boolean;
  /** Tokens the model may spend on reasoning. Bedrock Claude only. */
  budgetTokens?: number;
  /** How hard the model reasons. OpenAI only. */
  effort?: LangGraphReasoningEffort;
}
export interface LangGraphAgentApprovalConfig {
  /** Globs on action IDs whose calls need approval. */
  required: string[];
  destructive: 'require' | 'skip';
  timeoutMinutes: number;
}
