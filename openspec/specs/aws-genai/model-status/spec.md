# aws-genai/model-status Specification

## Purpose

Defines how an agent's model is described and checked.

## Requirements

### Requirement: Describing an agent's model

The backend SHALL describe the model behind an agent from configuration without
credentials: provider, model id, region or endpoint, and a `configured` status. An
endpoint SHALL NOT carry URL user information, query or fragment.

#### Scenario: Secrets are never returned

- **WHEN** a client reads the model status of an OpenAI-backed agent
- **THEN** the response contains no API key and no URL user information

#### Scenario: Unknown agent

- **WHEN** the agent does not exist
- **THEN** the response is 404

### Requirement: On-demand connection check

The backend SHALL probe the model service only when asked, with a 5 second
timeout, report `connected` or `unreachable` with a generic message, and cache the
result for 30 seconds. A Bedrock model SHALL be reported as `configured` without any
outbound call.

#### Scenario: Unreachable service

- **WHEN** the model service does not answer
- **THEN** the status is `unreachable` and the message omits hostnames and keys

#### Scenario: Bedrock

- **WHEN** the check runs for a Bedrock agent
- **THEN** no outbound call is made and the status stays `configured`
