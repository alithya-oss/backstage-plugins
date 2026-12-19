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

import { trace } from '@opentelemetry/api';
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base';
import { mockServices } from '@backstage/backend-test-utils';
import {
  BaseModelConfig,
  Model,
  type ModelStreamEvent,
} from '@strands-agents/sdk';
import { StrandsAgentType } from '../StrandsAgentType';
import { memorySnapshotStorage } from '../__testUtils__';
import { resetStrandsTracingForTests, setupStrandsTracing } from './tracing';

const logger = mockServices.logger.mock();
const setupTracer = jest.fn();
const loadTelemetry = async () => ({ setupTracer });

describe('setupStrandsTracing', () => {
  beforeEach(() => {
    resetStrandsTracingForTests();
    trace.disable();
    setupTracer.mockClear();
  });
  afterAll(() => trace.disable());

  it('sets up nothing when disabled', async () => {
    await expect(
      setupStrandsTracing(false, logger, loadTelemetry),
    ).resolves.toBe('disabled');
    expect(setupTracer).not.toHaveBeenCalled();
  });

  it('exports over OTLP when no provider is registered, once', async () => {
    await expect(
      setupStrandsTracing(true, logger, loadTelemetry),
    ).resolves.toBe('otlp');
    await setupStrandsTracing(true, logger, loadTelemetry);

    expect(setupTracer).toHaveBeenCalledTimes(1);
    expect(setupTracer).toHaveBeenCalledWith({ exporters: { otlp: true } });
  });

  it('keeps the provider the process already registered', async () => {
    trace.setGlobalTracerProvider(new BasicTracerProvider());

    await expect(
      setupStrandsTracing(true, logger, loadTelemetry),
    ).resolves.toBe('existing-provider');
    expect(setupTracer).not.toHaveBeenCalled();
  });
});

describe('tracing of a run', () => {
  it('records spans of the run without the API key', async () => {
    resetStrandsTracingForTests();
    trace.disable();
    const exporter = new InMemorySpanExporter();
    const provider = new BasicTracerProvider({
      spanProcessors: [new SimpleSpanProcessor(exporter)],
    });
    trace.setGlobalTracerProvider(provider);
    const apiKey = 'sk-secret-key-1234567890';
    class Stub extends Model<BaseModelConfig> {
      updateConfig(): void {}
      getConfig(): BaseModelConfig {
        return { modelId: 'stub' };
      }
      async *stream(): AsyncGenerator<ModelStreamEvent> {
        yield { type: 'modelMessageStartEvent', role: 'assistant' };
        yield { type: 'modelContentBlockStartEvent' };
        yield {
          type: 'modelContentBlockDeltaEvent',
          delta: { type: 'textDelta', text: 'hi' },
        };
        yield { type: 'modelContentBlockStopEvent' };
        yield { type: 'modelMessageStopEvent', stopReason: 'endTurn' };
      }
    }
    await setupStrandsTracing(true, logger, loadTelemetry);
    const agent = new StrandsAgentType({
      actions: {} as any,
      tools: [],
      snapshotStorage: memorySnapshotStorage(),
      name: 'traced',
      config: {
        model: { provider: 'open-responses', apiKey, modelId: 'm' },
        state: { type: 'database' },
        runtime: { type: 'in-process' },
        approval: { required: [], destructive: 'require', timeoutMinutes: 30 },
        tracing: { enabled: true },
      },
      model: new Stub(),
      logger,
    });

    const stream = await agent.stream('hello', 's1', true, [], [], logger, {
      credentials: {} as any,
    });
    const reader = stream.getReader();
    while (!(await reader.read()).done) {
      // Drained.
    }

    const spans = exporter.getFinishedSpans();
    expect(spans.length).toBeGreaterThan(0);
    expect(
      JSON.stringify(spans.map(s => [s.name, s.attributes, s.events])),
    ).not.toContain(apiKey);
    trace.disable();
  });
});
