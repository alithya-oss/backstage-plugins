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
import { LoggerService } from '@backstage/backend-plugin-api';

/** Which tracer the module found, for the log and for tests. @internal */
export type TracingSetup = 'disabled' | 'existing-provider' | 'otlp';

let configured: TracingSetup | undefined;

/** Whether an OpenTelemetry tracer provider is registered globally. */
function hasRegisteredProvider(): boolean {
  const provider: any = trace.getTracerProvider();
  const delegate =
    typeof provider?.getDelegate === 'function'
      ? provider.getDelegate()
      : provider;
  return delegate?.constructor?.name !== 'NoopTracerProvider';
}

/**
 * Sets up the traces of the Strands SDK.
 *
 * Nothing happens when tracing is off. When the Backstage process already
 * registered a tracer provider, its exporter is used and none is added.
 * Otherwise the SDK registers one that exports over OTLP and reads the
 * standard `OTEL_EXPORTER_OTLP_*` variables. An existing provider is never
 * replaced, and the setup runs at most once per process.
 *
 * @internal
 */
export async function setupStrandsTracing(
  enabled: boolean,
  logger: LoggerService,
  // Loaded on demand: the OpenTelemetry SDK packages are optional peers.
  loadTelemetry: () => Promise<{
    setupTracer: (config: { exporters: { otlp: boolean } }) => unknown;
  }> = () => import('@strands-agents/sdk/telemetry'),
): Promise<TracingSetup> {
  if (!enabled) {
    return 'disabled';
  }
  if (configured) {
    return configured;
  }
  if (hasRegisteredProvider()) {
    configured = 'existing-provider';
    logger.info('Strands tracing uses the registered OpenTelemetry provider');
    return configured;
  }
  const { setupTracer } = await loadTelemetry();
  setupTracer({ exporters: { otlp: true } });
  configured = 'otlp';
  logger.info('Strands tracing exports over OTLP');
  return configured;
}

/** Forgets the setup. For tests only. @internal */
export function resetStrandsTracingForTests(): void {
  configured = undefined;
}
