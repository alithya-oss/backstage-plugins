## ADDED Requirements

### Requirement: In-process runtime

By default the `strands` agent type SHALL run the Strands agent inside the
Backstage backend process.

#### Scenario: Default runtime

- **WHEN** an agent selects no runtime
- **THEN** it runs in the backend process

### Requirement: Amazon Bedrock AgentCore Runtime

An agent SHALL be able to select Amazon Bedrock AgentCore Runtime as its
runtime. The module SHALL only call an agent the adopter has already deployed,
identified by its runtime ARN in configuration, and SHALL NOT deploy or modify
it. It SHALL stream the remote response as `ChatEvent`, using the same
credential chain and region settings as the Bedrock provider, and SHALL stop the
remote call when the caller aborts.

#### Scenario: Remote agent answers

- **WHEN** an agent selects AgentCore Runtime with a valid runtime ARN
- **THEN** messages go to that runtime and its response streams to the Assistant page

#### Scenario: Remote failure

- **WHEN** the runtime is unreachable or returns an error
- **THEN** the stream emits an error event that carries the reason, and the backend keeps running

#### Scenario: Module never deploys

- **WHEN** an agent starts with AgentCore Runtime selected
- **THEN** the module issues no create, update or delete call against the runtime

### Requirement: AgentCore deployment guide

The documentation SHALL give step-by-step instructions to deploy a Strands agent
to Amazon Bedrock AgentCore Runtime and to configure the module to call it,
including the AWS IAM permissions the Backstage backend needs.

#### Scenario: Reader follows the guide

- **WHEN** a reader follows the guide from a Strands agent to a configured Backstage agent
- **THEN** the guide covers deployment, the runtime ARN, the module configuration and the required IAM permissions in order
