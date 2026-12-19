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
  StrandsAgentConfig,
  StrandsApprovalConfig,
  StrandsBedrockModelConfig,
  StrandsInferenceParameters,
  StrandsModelConfig,
  StrandsOpenResponsesModelConfig,
  StrandsRuntimeConfig,
  StrandsStateConfig,
} from './types';

/** @internal */
export const DEFAULT_APPROVAL_TIMEOUT_MINUTES = 30;

/**
 * Thrown for a configuration the agent cannot start with. The message names
 * the agent and the offending key.
 *
 * @internal
 */
export class StrandsConfigError extends Error {
  constructor(agent: string, key: string, problem: string) {
    super(`genai.agents.${agent}.${key}: ${problem}`);
    this.name = 'StrandsConfigError';
  }
}

class Reader {
  constructor(
    readonly agent: string,
    readonly prefix: string,
    readonly config: Config,
  ) {}

  fail(key: string, problem: string): never {
    throw new StrandsConfigError(
      this.agent,
      this.prefix ? `${this.prefix}.${key}` : key,
      problem,
    );
  }

  child(key: string): Reader | undefined {
    const config = this.config.has(key)
      ? this.config.getOptionalConfig(key)
      : undefined;
    return config
      ? new Reader(
          this.agent,
          this.prefix ? `${this.prefix}.${key}` : key,
          config,
        )
      : undefined;
  }

  requiredChild(key: string): Reader {
    return this.child(key) ?? this.fail(key, 'is required');
  }

  optionalString(key: string): string | undefined {
    const value = this.read(key, () => this.config.getOptionalString(key));
    if (value !== undefined && value.trim() === '') {
      this.fail(key, 'must not be empty');
    }
    return value;
  }

  string(key: string): string {
    return this.optionalString(key) ?? this.fail(key, 'is required');
  }

  optionalNumber(key: string): number | undefined {
    return this.read(key, () => this.config.getOptionalNumber(key));
  }

  optionalBoolean(key: string): boolean | undefined {
    return this.read(key, () => this.config.getOptionalBoolean(key));
  }

  optionalStringArray(key: string): string[] | undefined {
    return this.read(key, () => this.config.getOptionalStringArray(key));
  }

  /** One of `values`, or `fallback` when the key is absent. */
  choice<T extends string>(key: string, values: readonly T[], fallback?: T): T {
    const value = this.optionalString(key);
    if (value === undefined) {
      return (
        fallback ?? this.fail(key, `is required, one of ${values.join(', ')}`)
      );
    }
    if (!values.includes(value as T)) {
      this.fail(key, `must be one of ${values.join(', ')}, got '${value}'`);
    }
    return value as T;
  }

  private read<T>(key: string, fn: () => T): T {
    try {
      return fn();
    } catch (error) {
      return this.fail(
        key,
        error instanceof Error ? error.message : 'is invalid',
      );
    }
  }
}

function readInference(reader: Reader): StrandsInferenceParameters {
  const maxTokens = reader.optionalNumber('maxTokens');
  if (
    maxTokens !== undefined &&
    (!Number.isInteger(maxTokens) || maxTokens <= 0)
  ) {
    reader.fail('maxTokens', 'must be a positive integer');
  }
  const temperature = reader.optionalNumber('temperature');
  if (temperature !== undefined && !(temperature >= 0)) {
    reader.fail('temperature', 'must be 0 or greater');
  }
  const topP = reader.optionalNumber('topP');
  if (topP !== undefined && !(topP >= 0 && topP <= 1)) {
    reader.fail('topP', 'must be between 0 and 1');
  }
  return { maxTokens, temperature, topP };
}

function readModel(reader: Reader): StrandsModelConfig {
  const provider = reader.choice('provider', ['bedrock', 'open-responses']);
  if (provider === 'bedrock') {
    const bedrock = reader.requiredChild('bedrock');
    const config: StrandsBedrockModelConfig = {
      region: bedrock.string('region'),
      modelId: bedrock.string('modelId'),
      profile: bedrock.optionalString('profile'),
      ...readInference(bedrock),
    };
    return { provider, ...config };
  }
  const openResponses = reader.requiredChild('openResponses');
  const config: StrandsOpenResponsesModelConfig = {
    apiKey: openResponses.string('apiKey'),
    modelId: openResponses.string('modelId'),
    baseUrl: openResponses.optionalString('baseUrl'),
    ...readInference(openResponses),
  };
  return { provider, ...config };
}

function readState(reader: Reader | undefined): StrandsStateConfig {
  const type = reader
    ? reader.choice('type', ['database', 'session-manager'], 'database')
    : 'database';
  if (!reader || type === 'database') {
    return { type: 'database' };
  }
  const manager = reader.requiredChild('sessionManager');
  const storage = manager.choice('storage', ['s3', 'file']);
  if (storage === 's3') {
    const s3 = manager.requiredChild('s3');
    return {
      type,
      storage: {
        type: 's3',
        bucket: s3.string('bucket'),
        prefix: s3.optionalString('prefix'),
        region: s3.optionalString('region'),
        profile: s3.optionalString('profile'),
      },
    };
  }
  const file = manager.requiredChild('file');
  return {
    type,
    storage: { type: 'file', directory: file.string('directory') },
  };
}

function readRuntime(reader: Reader | undefined): StrandsRuntimeConfig {
  const type = reader
    ? reader.choice('type', ['in-process', 'agentcore'], 'in-process')
    : 'in-process';
  if (!reader || type === 'in-process') {
    return { type: 'in-process' };
  }
  const agentcore = reader.requiredChild('agentcore');
  return {
    type,
    runtimeArn: agentcore.string('runtimeArn'),
    region: agentcore.optionalString('region'),
    profile: agentcore.optionalString('profile'),
  };
}

function readApproval(reader: Reader | undefined): StrandsApprovalConfig {
  if (!reader) {
    return {
      required: [],
      destructive: 'require',
      timeoutMinutes: DEFAULT_APPROVAL_TIMEOUT_MINUTES,
    };
  }
  const timeoutMinutes =
    reader.optionalNumber('timeoutMinutes') ?? DEFAULT_APPROVAL_TIMEOUT_MINUTES;
  if (!Number.isFinite(timeoutMinutes) || timeoutMinutes <= 0) {
    reader.fail('timeoutMinutes', 'must be greater than 0');
  }
  return {
    required: reader.optionalStringArray('required') ?? [],
    destructive: reader.choice('destructive', ['require', 'skip'], 'require'),
    timeoutMinutes,
  };
}

/**
 * Reads and validates `genai.agents.<name>.strands`. Throws a
 * {@link StrandsConfigError} naming the agent and the key for any setting the
 * agent cannot start with.
 *
 * @param agentName - name of the agent, used in error messages
 * @param agentConfig - configuration of the agent, `genai.agents.<name>`
 * @internal
 */
export function readStrandsAgentConfig(
  agentName: string,
  agentConfig: Config,
): StrandsAgentConfig {
  const root = new Reader(agentName, '', agentConfig).requiredChild('strands');

  const runtime = readRuntime(root.child('runtime'));
  const stateReader = root.child('state');
  const modelReader = root.child('model');

  if (runtime.type === 'agentcore') {
    // The remote agent owns its state and its model.
    if (stateReader) {
      root.fail('state', 'is not allowed when runtime.type is agentcore');
    }
    return {
      model: undefined,
      state: { type: 'database' },
      runtime,
      approval: readApproval(root.child('approval')),
      tracing: { enabled: readTracing(root.child('tracing')) },
    };
  }

  const modelConfig = modelReader ?? root.fail('model', 'is required');
  return {
    model: readModel(modelConfig),
    state: readState(stateReader),
    runtime,
    approval: readApproval(root.child('approval')),
    tracing: { enabled: readTracing(root.child('tracing')) },
  };
}

function readTracing(reader: Reader | undefined): boolean {
  return reader?.optionalBoolean('enabled') ?? false;
}
