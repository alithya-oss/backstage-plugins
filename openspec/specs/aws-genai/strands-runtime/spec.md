# aws-genai/strands-runtime Specification

## Purpose

TBD - created by archiving change add-strands-agent-support. Update Purpose after archive.

## Requirements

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

### Requirement: Remote runtime capabilities

An agent that runs on AgentCore Runtime owns its state and tools, so the module
SHALL refuse a configuration that sets `state`, `tools` or `peerAgents` for it,
naming the key. The module SHALL omit `getPendingApprovals`, `getCheckpointId`,
`hasCheckpoint` and `suggestFollowUps` for it. `describeModel` SHALL report the
runtime from configuration, and `checkModel` SHALL read the runtime status with a
read-only call.

#### Scenario: Unsupported key on a remote agent

- **WHEN** an agent selects AgentCore Runtime and also sets `state`
- **THEN** startup fails for that agent and the message names the `state` key

#### Scenario: Remote runtime status

- **WHEN** `checkModel` runs for a remote agent
- **THEN** it reads the runtime status without creating, updating or deleting anything, and returns unavailable with a reason when the runtime is not ready

### Requirement: AgentCore deployment guide

The documentation SHALL give step-by-step instructions to deploy a Strands agent
to Amazon Bedrock AgentCore Runtime and to configure the module to call it,
including the AWS IAM permissions the Backstage backend needs.

#### Scenario: Reader follows the guide

- **WHEN** a reader follows the guide from a Strands agent to a configured Backstage agent
- **THEN** the guide covers deployment, the runtime ARN, the module configuration and the required IAM permissions in order
