# aws-genai/strands-tracing Specification

## Purpose

TBD - created by archiving change add-strands-agent-support. Update Purpose after archive.

## Requirements

### Requirement: OpenTelemetry tracing over OTLP

The `strands` agent type SHALL emit Strands OpenTelemetry traces and export them
over OTLP into the Backstage OpenTelemetry setup, controlled by configuration.
Tracing SHALL be off unless enabled. Trace attributes MUST NOT contain API keys
or credentials. The module SHALL NOT add a Langfuse integration.

#### Scenario: Tracing enabled

- **WHEN** tracing is enabled and a run completes
- **THEN** a trace for the run reaches the configured OTLP exporter

#### Scenario: Tracing disabled

- **WHEN** tracing is not enabled
- **THEN** the module exports no trace data

#### Scenario: Secrets stay out of traces

- **WHEN** a run uses an API key
- **THEN** no trace attribute contains the key
