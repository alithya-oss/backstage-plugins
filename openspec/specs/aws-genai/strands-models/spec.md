# aws-genai/strands-models Specification

## Purpose

TBD - created by archiving change add-strands-agent-support. Update Purpose after archive.

## Requirements

### Requirement: Amazon Bedrock model provider

The `strands` agent type SHALL support Amazon Bedrock as a model provider. It
SHALL authenticate with the AWS SDK default credential chain, with an optional
`profile` and `region`. Model id and inference parameters (maximum tokens,
temperature, topP) SHALL be configurable per agent.

#### Scenario: Default credential chain

- **WHEN** a Bedrock agent sets no profile
- **THEN** the module uses the default AWS credential chain

#### Scenario: Named profile and region

- **WHEN** a Bedrock agent sets `profile` and `region`
- **THEN** requests use that profile and region

#### Scenario: Inference parameters

- **WHEN** the agent sets maximum tokens, temperature or topP
- **THEN** each value is sent with model requests

### Requirement: Open Responses model provider

The `strands` agent type SHALL support models served through the Open Responses
API, including OpenAI and any compatible gateway. Base URL, model id and
inference parameters SHALL be configurable per agent. The API key SHALL be read
only from configuration marked secret, MUST NOT be logged, and MUST NOT appear
in an error message or a stream event.

#### Scenario: OpenAI endpoint

- **WHEN** an agent selects the Open Responses provider with an API key and a model id
- **THEN** requests go to the OpenAI endpoint with that key

#### Scenario: Compatible gateway

- **WHEN** an agent also sets a base URL
- **THEN** requests go to that URL

#### Scenario: Missing key

- **WHEN** the provider needs a key and none is configured
- **THEN** startup fails for that agent and the message names the missing key but no key value

#### Scenario: Provider error

- **WHEN** the endpoint rejects a request
- **THEN** the error event carries the status and reason and never the API key
