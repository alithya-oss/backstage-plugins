# aws-genai/strands-agent Specification

## Purpose

TBD - created by archiving change add-strands-agent-support. Update Purpose after archive.

## Requirements

### Requirement: Strands agent type registration

The package `@alithya-oss/backstage-plugins-aws-genai-agent-strands` SHALL
provide a backend module for plugin `aws-genai`, module id `agent-strands`,
which registers an agent type named `strands` through `agentTypeExtensionPoint`.
An agent SHALL use it when its configuration sets `type: strands`. The backend
package SHALL NOT depend on the Strands SDK, and the module SHALL NOT change the
behaviour of other agent types.

#### Scenario: Agent selects the strands type

- **WHEN** an agent is configured with `type: strands` and the module is installed
- **THEN** the backend creates the agent with the `strands` factory and serves
  its conversations through the existing routes

#### Scenario: Module installed next to LangGraph

- **WHEN** both the LangGraph and Strands modules are installed and an agent omits `type`
- **THEN** the backend refuses to start that agent and says `type` is required,
  as it does for any two installed agent types

#### Scenario: Module not installed

- **WHEN** an agent sets `type: strands` and the module is not installed
- **THEN** the backend reports that the agent type is unknown, and other agents are unaffected

### Requirement: Agent configuration schema

The module SHALL read per-agent settings under `genai.agents.<name>.strands`
and SHALL ship a `config.d.ts` that declares them. Every credential or API key
SHALL be marked `@visibility secret`. The module MUST reject an invalid
configuration at startup with a message naming the agent and the offending key,
and MUST NOT start that agent.

#### Scenario: Valid configuration

- **WHEN** an agent has a `strands` block with a valid model, state and runtime selection
- **THEN** the agent starts and its settings take effect

#### Scenario: Invalid configuration

- **WHEN** the `strands` block names an unknown model provider or omits a required key
- **THEN** startup fails for that agent with a message that names the agent and the key

#### Scenario: Secrets are not exposed

- **WHEN** the configuration schema is read by the Backstage config loader
- **THEN** keys holding API keys or credentials are secret and never reach the frontend

### Requirement: Streaming chat events

The `strands` agent type SHALL implement `stream` and map Strands SDK events to
`ChatEvent` so the existing Assistant page renders them without change: text
deltas, tool calls with their inputs and results, and the end of the turn. The
stream SHALL end with an error event, not an unhandled rejection, when the model
or a tool fails. The stream SHALL stop and release its resources when the
caller's `AbortSignal` aborts.

#### Scenario: Text answer

- **WHEN** the model answers a message without tools
- **THEN** the stream emits the text as incremental events and then a final event

#### Scenario: Tool call

- **WHEN** the model calls a tool
- **THEN** the stream emits an event for the call with its name and input, then one with its result

#### Scenario: Model failure

- **WHEN** the model call fails
- **THEN** the stream emits an error event and closes

#### Scenario: Caller aborts

- **WHEN** the caller aborts the signal during a run
- **THEN** the run stops, no further events are emitted and no tool starts afterwards

### Requirement: Non-streaming generation

The `strands` agent type SHALL implement `generate` and return the final text.
When `responseFormat` is supplied, the result SHALL conform to it, or the call
SHALL fail with an error that says the output did not match.

#### Scenario: Plain generation

- **WHEN** `generate` is called with a prompt
- **THEN** it returns the model's final answer as a `GenerateResponse`

#### Scenario: Structured output mismatch

- **WHEN** `responseFormat` is set and the model output does not conform
- **THEN** the call fails with an error, not a partial result

### Requirement: Tool bridging under the caller's credentials

The module SHALL convert the tools passed to `AgentTypeFactory.create`, the
Backstage actions passed to `stream` and `generate`, and the peer agents, into
Strands tools. Every action and peer call SHALL run with the credentials of the
user who sent the message. Tool names, descriptions and input schemas SHALL be
preserved. A tool that cannot be converted SHALL be left out and logged with its
name and the reason, and SHALL NOT stop the agent from starting.

#### Scenario: Action available to the model

- **WHEN** an agent has a registry action in its configuration
- **THEN** the model can call it, and the call runs with the sender's credentials

#### Scenario: Peer agent call

- **WHEN** the model calls a peer agent
- **THEN** the peer runs with the sender's credentials and its output returns to the model as the tool result

#### Scenario: Unconvertible tool

- **WHEN** a provided tool cannot be converted
- **THEN** the agent starts without it and the log names the tool and the reason

### Requirement: Tool approval parity

For tools matching `tools.approval`, the `strands` agent type SHALL pause the
run before any side effect, report the pending approvals, and continue only
after a decision, following the `aws-genai/tool-approval` behaviour: approve
runs the tool with the approving user's credentials, and reject, expiry or
supersede deny it and tell the model so. It SHALL implement `getPendingApprovals`
and accept `resume` decisions in `stream`.

#### Scenario: Approve

- **WHEN** a gated tool is called and the user approves
- **THEN** the tool runs with the approving user's credentials and the answer continues

#### Scenario: Reject

- **WHEN** a gated tool is called and the user rejects
- **THEN** the tool does not run and the model is told it was denied

#### Scenario: Pending approvals after a restart

- **WHEN** the backend restarts while an approval is pending
- **THEN** `getPendingApprovals` still returns it and a later decision resumes the run

### Requirement: Branching from a checkpoint

The `strands` agent type SHALL implement `getCheckpointId` and `hasCheckpoint`,
and `stream` SHALL accept `checkpointId` to start a new branch from an earlier
point of the conversation, following the `aws-genai/branching` behaviour. The
module SHALL provide this itself where the SDK has no native checkpointer.

#### Scenario: Branch from an earlier turn

- **WHEN** a message is sent with the `checkpointId` of an earlier turn
- **THEN** the model sees the conversation as it was at that point, and the later turns stay available in the original branch

#### Scenario: Unknown checkpoint

- **WHEN** `checkpointId` does not exist in the session
- **THEN** `hasCheckpoint` returns false and the request is refused without calling the model

### Requirement: Follow-ups and model status

The `strands` agent type SHALL implement `suggestFollowUps`, returning up to the
requested count of suggestions. It SHALL implement `describeModel` without a
network call, and `checkModel`, which reports whether the configured model can
be reached and fails within the bounds of the supplied signal.

#### Scenario: Follow-up suggestions

- **WHEN** suggestions are requested for a finished turn with a count
- **THEN** at most that many suggestions return

#### Scenario: Model status

- **WHEN** `describeModel` is called
- **THEN** it returns the configured provider and model id with no network call

#### Scenario: Model unreachable

- **WHEN** `checkModel` runs and the model cannot be reached
- **THEN** it returns an unavailable status that carries a reason, and does not throw

### Requirement: Packaging and documentation

The package SHALL be a published backend module at version `0.1.0` with a
`minor` changeset, an API report, and a README. The workspace dev backend SHALL
install it and `app-config.yaml` SHALL contain an example Strands agent. The
documentation under `workspaces/aws/docs/genai/` SHALL include a Strands agent
page and an update to `agent-types.md`.

#### Scenario: Dev backend runs the agent

- **WHEN** a developer starts the workspace with the example configuration and AWS credentials
- **THEN** the example Strands agent answers on the Assistant page

#### Scenario: Documentation present

- **WHEN** a reader opens the genai docs
- **THEN** they find a Strands agent page and the agent types page lists `strands`
