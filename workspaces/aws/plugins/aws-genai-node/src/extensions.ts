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

import { createExtensionPoint } from '@backstage/backend-plugin-api';
import { StructuredToolInterface } from '@langchain/core/tools';
import { AgentTypeFactory } from './types';

/**
 * @public
 */
export interface AgentToolExtensionPoint {
  addTools(...tools: StructuredToolInterface[]): void;
}

/**
 * @public
 */
export const agentToolExtensionPoint =
  createExtensionPoint<AgentToolExtensionPoint>({
    id: 'aws-genai.function',
  });

/**
 * @public
 */
export interface AgentTypeExtensionPoint {
  addAgentType(factory: AgentTypeFactory): void;
}

/**
 * @public
 */
export const agentTypeExtensionPoint =
  createExtensionPoint<AgentTypeExtensionPoint>({
    id: 'aws-genai.agent-type',
  });

/**
 * A source an answer cites, found in the output of a tool call.
 *
 * @public
 */
export interface GenaiSource {
  /** What the source is, such as `techdocs` or `catalog`. */
  kind: string;
  title: string;
  /**
   * An `http(s)` URL, or a path relative to the Backstage app. Any other
   * scheme is shown as text and not linked.
   */
  url?: string;
  /** Reference of a catalog entity, which the app links to its entity page. */
  entityRef?: string;
  snippet?: string;
}

/**
 * A finished tool call, as handed to a source extractor.
 *
 * @public
 */
export interface GenaiSourceToolCall {
  /** Name of the tool, as the model called it. */
  toolName: string;
  /** ID of the registry action behind the tool, when known. */
  actionId?: string;
  /** The arguments the tool ran with. JSON is parsed; other text is kept as is. */
  input: unknown;
  /** The tool's output. JSON is parsed; other text is kept as is. */
  output: unknown;
}

/**
 * Finds the sources a tool call's output points at.
 *
 * @public
 */
export interface GenaiSourceExtractor {
  /**
   * Action IDs the extractor reads, as globs where `*` matches any characters,
   * such as `my-plugin:search-*`. A tool whose action ID is not known is
   * matched by its name.
   */
  tools: string[];
  /**
   * Returns the sources of a successful call. A thrown error is logged and
   * counts as no sources, so an extractor never fails a run.
   */
  extract(call: GenaiSourceToolCall): GenaiSource[] | Promise<GenaiSource[]>;
}

/**
 * @public
 */
export interface GenaiSourceExtractorsExtensionPoint {
  addSourceExtractors(...extractors: GenaiSourceExtractor[]): void;
}

/**
 * @public
 */
export const genaiSourceExtractorsExtensionPoint =
  createExtensionPoint<GenaiSourceExtractorsExtensionPoint>({
    id: 'aws-genai.source-extractors',
  });
