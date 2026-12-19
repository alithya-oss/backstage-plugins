## Context

`aws-genai-backend` selects an `AgentTypeFactory` by the agent's `type` and calls
`create(agentConfig, tools: ToolInterface[])`. The returned `AgentType` serves
`stream`, `generate` and optional capabilities (`getPendingApprovals`,
`getCheckpointId`, `hasCheckpoint`, `suggestFollowUps`, `describeModel`,
`checkModel`). `aws-genai-agent-langgraph` is the only implementation. It
builds the LangGraph agent for every call, so tools can close over the caller's
credentials, and keeps conversation state in a LangGraph checkpointer.

The Strands TypeScript SDK (`@strands-agents/sdk`, inspected at 1.29.0) offers
most of what the LangGraph module takes from LangGraph:

| Need               | LangGraph                       | Strands SDK                                                                                                                            |
| ------------------ | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Pause for approval | `interrupt()` in a tool         | `BeforeToolCallEvent.interrupt()`; run ends with `stopReason: 'interrupt'`; resume by passing `InterruptResponseContent[]` to `stream` |
| Conversation state | checkpointer (Postgres, SQLite) | `SessionManager` over a `SnapshotStorage` (S3, file, or custom)                                                                        |
| Branching          | `checkpoint_id`                 | immutable snapshots with ids, `SessionManager.restoreSnapshot({ snapshotId })`                                                         |
| Cancellation       | `AbortSignal`                   | `agent.cancel()`, result `stopReason: 'cancelled'`                                                                                     |
| Tracing            | Langfuse callback               | OpenTelemetry through `@opentelemetry/api`                                                                                             |

Constraints: the backend package must not depend on the Strands SDK; existing
agent types, routes and the frontend stay unchanged; the requester's decisions in
`proposal.md` fix scope (Bedrock and Open Responses, parity with LangGraph,
database and session manager state, in-process and AgentCore Runtime, OTLP
tracing).

## Goals / Non-Goals

Goals:

- A `strands` agent type with feature parity to `langgraph-react` for in-process agents.
- No change to `aws-genai-node`, `aws-genai-backend` or `aws-genai-common`.
- Fail at startup, with the agent name and key, on any configuration that cannot work.

Non-Goals:

- Deploying or managing AgentCore Runtime resources (documentation only).
- Ollama or other model providers, Langfuse, Strands multi-agent patterns (swarm, graph).
- Migrating existing LangGraph conversations.

## Decisions

### 1. Package shape and module wiring

New package `workspaces/aws/plugins/aws-genai-agent-strands`, a
`createBackendModule({ pluginId: 'aws-genai', moduleId: 'agent-strands' })`
mirroring `genAiPluginForBackstageModuleLangGraphAgent`. Dependencies:
`rootConfig`, `logger`, `database`, `actionsServiceRef` and
`agentTypeExtensionPoint`. It calls `addAgentType({ create, getTypeName: () => 'strands' })`.

Layout:

```
src/module.ts            module registration
src/StrandsAgentType.ts  AgentType implementation (in-process)
src/remote/              AgentCore Runtime AgentType
src/config/              config reading, validation, types
src/models/              Bedrock, Open Responses model builders
src/state/               SessionManager builders, DatabaseSnapshotStorage
src/tools/               action, peer agent and toolkit tool bridges
src/approval/            approval hook, pending approval reading
src/events/              Strands event to ChatEvent mapping
src/tracing/             OTLP tracing setup
config.d.ts
```

`create` returns the in-process or the remote `AgentType` according to
`runtime`. Alternatives rejected: a Strands path inside `aws-genai-backend`
(forces the SDK on every adopter) and a fork of the LangGraph module (shares no
useful code, since only the approval glob matching is common).

The approval glob matching (`requiresApproval`) is small and lives in the
LangGraph package. The Strands package gets its own copy rather than a
dependency on the LangGraph package. Moving it to `aws-genai-node` is a possible later cleanup, not part of this change.

### 2. One agent per call, state from a snapshot

Like the LangGraph module, the Strands `Agent` is built for each `stream`,
`generate` and `getPendingApprovals` call. Tools for registry actions and peer
agents close over that call's `credentials` and `signal`, which is how every
action runs as the sender. State is not kept in the object: it is restored from
the session snapshot on construction and saved by the session manager.

Cost: constructing an `Agent` and restoring one snapshot per request. Accepted
for the same reason as in LangGraph: it is the only way to keep credentials out
of shared state. The model client (`BedrockModel`, `OpenAIModel`) is built once
per agent in `create` and reused.

### 3. Tool bridging and the neutral tool description

`AgentTypeFactory.create` passes `ToolInterface[]` (LangChain) for toolkit tools
such as Brave search. The decision is to convert them in the module and not to
add a neutral description to `aws-genai-node`.

Conversion keeps what matters: `name`, `description` and the input schema
(`tool.schema`, converted to JSON Schema with the Zod conversion the SDK
accepts). Execution calls `tool.invoke(input, { configurable: { credentials }, signal })`, the
same call shape LangGraph uses (`configurable.credentials`), so toolkit tools
that read credentials from `configurable` keep working. Approval metadata
does not travel on `ToolInterface` today: toolkit tools are not gated, only
registry actions are, and those arrive as `ActionsServiceAction` with `id` and
`attributes`, not as LangChain tools.

Consequence: `@langchain/core` is a dependency of the Strands module, used only
to call `invoke` and to read the schema. This is acceptable because
`aws-genai-node` already exposes the type. If a later toolkit tool needs
information `ToolInterface` cannot carry, a neutral description in
`aws-genai-node` is an additive change then. A tool whose schema cannot be
converted is skipped and logged with its name and reason, as the spec requires.

Registry actions become Strands tools named after the action, with the action's
description and input schema. Peer agents become `query-agent-<name>` tools with
a single `query` string input, exactly as in LangGraph (`PeerAgentToolInstance`).

### 4. Streaming and event mapping

`agent.stream(input, { signal })` is consumed in a `ReadableStream<ChatEvent>`.
Mapping from SDK events:

| SDK event                              | `ChatEvent`                                                           |
| -------------------------------------- | --------------------------------------------------------------------- |
| model text delta                       | `ChunkEvent { token }`                                                |
| model reasoning delta (when enabled)   | `ReasoningEvent { token }`                                            |
| tool use start (`BeforeToolCallEvent`) | `ToolEvent { name, input, id }`                                       |
| `ToolResultEvent`                      | `ToolResultEvent { id, output, isError }`                             |
| interrupt of kind `approval`           | `ApprovalRequestEvent`, then `DoneEvent { finishReason: 'approval' }` |
| `AgentResultEvent` with end of turn    | `DoneEvent { finishReason: 'stop' }`                                  |
| `stopReason: 'cancelled'`              | `DoneEvent { finishReason: 'cancelled' }`                             |
| thrown error                           | `ErrorEvent { message }`, then close                                  |

`ResponseEvent { sessionId }` is emitted first, as the LangGraph transform does.
`SourceEvent` is produced by the same rules as the LangGraph transform: the
mapping module reuses the rules by copy, with a test per rule, so the
Assistant page shows the same sources.

The exact SDK event class names are the 1.29.0 ones and are pinned by tests that
feed recorded event sequences to the mapper. The SDK is `>=1.0` in the proposal;
the module pins a tested range and the Tasks include a spike to confirm event
shapes before the mapper is written.

Errors: provider errors are reduced to status and reason before they reach an
`ErrorEvent`. The Open Responses API key and any `Authorization` header are
never part of a message; the error mapper builds the message from allowed
fields instead of stringifying the error.

Cancellation: on `signal` abort the module calls `agent.cancel()`, closes the
stream, and starts no further tool. Tools receive `cancelSignal`.

### 5. Tool approval

For a registry action that `requiresApproval` (glob in `tools.approval.required`,
or destructive with `destructive: require`), the bridged tool is gated by a hook
on `BeforeToolCallEvent`. The hook calls `event.interrupt({ name: 'approval',
reason: { kind: 'approval', toolCallId, action, name, input, expiresAt } })`.

- Not interactive (`options.approval.interactive !== true`): the hook cancels the
  call with a refusal result instead of interrupting, matching LangGraph.
- Pause: the stream emits `ApprovalRequestEvent` for each unanswered interrupt
  and ends with `DoneEvent { finishReason: 'approval' }`. The interrupt is part
  of the snapshot (`interrupts` field of the `session` preset), so it survives a
  restart and several backend instances.
- Resume: `stream(…, { resume })` maps each `AgentApprovalDecision` to an
  `InterruptResponseContent` and passes them as the input. The hook returns the
  response: `approve` lets the call run, with the approving user's credentials,
  because the agent for the resume call is built with those credentials;
  `reject`, `expired` and `superseded` cancel the call with the same denial texts
  as LangGraph (`deniedResult`).
- Expiry: `expiresAt` is stored in the interrupt reason. A resume after
  `expiresAt` counts as `expired`.
- `getPendingApprovals` loads the latest snapshot through the storage and reads
  its unanswered approval interrupts. It builds no agent and does not call a model.

Risk: pending interrupts must be saved when a run pauses. Whether the session
manager saves on interrupt depends on `saveLatestOn`. The module sets `message`
and additionally saves explicitly when a run ends with `stopReason: 'interrupt'`
(see Risks).

### 6. Conversation state, session manager and branching

Every in-process agent uses the SDK `SessionManager` with `sessionId` equal to
the Backstage session id. What changes is its storage:

- `state.type: database` (default): `DatabaseSnapshotStorage`, an implementation
  of the SDK `SnapshotStorage` over the plugin database (knex through
  `coreServices.database`). Table `aws_genai_strands_snapshots` (session id,
  scope, scope id, snapshot id, is_latest, kind, created_at, JSON payload), created by
  a migration in the package that uses its own knex migrations table
  (`knex_migrations_strands`) because the plugin's other migrations share the
  database. `kind` is `latest`, `immutable` or `manifest`. The session manager
  gets the storage through a wrapper that drops `systemPrompt` from saved
  snapshots: the prompt of a run holds the run context, which is never stored,
  and a restored prompt would override the configured one. It works on SQLite (development) and PostgreSQL
  (production), so state survives restarts and several instances, and every query
  filters on session id, so sessions are isolated.
- `state.type: session-manager`: a named SDK storage, `s3` (bucket, prefix,
  region, optional profile) or `file` (directory). The first release exposes
  these two, which the SDK ships. Custom storage classes are out of scope.

Why one `SessionManager` for both: approval and branching need the same SDK
mechanisms (interrupt state in the snapshot, immutable snapshot ids), so the two
choices differ only in where bytes go. The alternative, a LangGraph-style
checkpointer written from scratch, duplicates what the SDK provides.

Branching:

- `getCheckpointId(sessionId, 'latest')` returns the id of the latest snapshot
  (from the manifest); `'first'` returns the oldest snapshot id, or undefined when
  there is none. `hasCheckpoint` loads that snapshot id and checks it exists.
- `stream` with `checkpointId` restores that immutable snapshot into the agent
  (`restoreSnapshot({ snapshotId })`), runs from it, and saves the result as the
  new latest snapshot. Earlier snapshots are never rewritten, so the original
  branch stays addressable by its ids. This matches LangGraph's fork in the same
  thread.
- An unknown `checkpointId` is refused before any model call.

Startup capability check: for each agent the module checks that the chosen
storage provides listing and immutable loading and that the session preset
includes `interrupts`. A storage that cannot be verified fails startup naming the
capability (spec: `strands-state`). The check is a table of the two supported
SDK storages plus the database storage, each declared with its capabilities.

### 7. Model providers

`models.ts` builds the SDK model once per agent.

- Bedrock: `BedrockModel` from the SDK root, with `region`, `modelId`,
  `maxTokens`, `temperature`, `topP`. Credentials: the AWS SDK default chain, or
  `fromIni({ profile })` when `profile` is set, as the LangGraph module does.
- Open Responses: `OpenAIModel` from `@strands-agents/sdk/models/openai`, which
  uses the Responses API by default, with `modelId`, optional `baseUrl`
  (`clientConfig.baseURL`), `apiKey` and the same inference parameters. It works
  against OpenAI and any gateway that implements the API.

Configuration is a discriminated choice, `model.provider: bedrock | open-responses`,
validated at startup. `describeModel` returns `{ provider, modelId }` from config
alone. `checkModel` sends a minimal one-token request under the supplied
signal, maps success to available and any failure to unavailable with a reason
reduced as in section 4, and never throws.

`suggestFollowUps` makes one extra call on the same model with a fixed
instruction and the last exchange, parses a JSON array, trims it to `count`, and
returns `[]` on any parse failure. It is called with the deadline the caller
gives, and the signal aborts it.

`generate` runs an agent with the same tools and returns the final text. With
`responseFormat`, it passes a Zod schema built from the JSON Schema to
`structuredOutputSchema` and fails with a clear error when the SDK reports that
the output did not conform.

### 8. Runtimes

`runtime.type: in-process` (default) builds the agent described above.

`runtime.type: agentcore` builds a remote `AgentType`:

- Calls the already deployed runtime identified by `runtimeArn` with
  `@aws-sdk/client-bedrock-agentcore` (`InvokeAgentRuntimeCommand`), signing with
  the same credential chain, `region` and `profile` as the Bedrock provider.
- Sends `{ prompt, sessionId }` and uses the Backstage session id as the runtime
  session id. The wire format of the request and of the streamed answer is the one
  the deployment guide produces: the guide's sample Strands agent serves it, and
  the module maps it to `ChunkEvent`, `ToolEvent`, `ToolResultEvent`,
  `ErrorEvent` and `DoneEvent`.
- Aborts the HTTP call when the caller's signal aborts.
- Issues no create, update or delete call.

A remote agent keeps its own state and runs its own tools. It therefore cannot
use Backstage registry actions under the user's credentials, nor the plugin's
snapshots. The consequences are specified (see the spec delta
`strands-runtime`): for `agentcore`, `tools`/`peerAgents` and `state` must not be
set (startup fails otherwise, naming the key), `getPendingApprovals`,
`getCheckpointId`, `hasCheckpoint` and `suggestFollowUps` are omitted (the
interface allows it), `describeModel` reports the runtime and `checkModel`
reads the runtime status with a read-only `GetAgentRuntime` call. This is the
one place where "parity with LangGraph" does not hold, and it follows from the
remote agent owning execution.

### 9. Tracing

`tracing.enabled` (default false). When enabled, the module relies on the
OpenTelemetry API global tracer, which the SDK's `getTracer()` uses. If the
Backstage process already registered a tracer provider (Backstage's
OpenTelemetry setup), spans flow to its OTLP exporter and the module adds no
exporter. If no provider is registered, the module calls
`setupTracer({ exporters: { otlp: true } })` from `@strands-agents/sdk/telemetry`,
which reads the standard `OTEL_EXPORTER_OTLP_*` variables. The module never
replaces an existing provider. When disabled, it neither calls `setupTracer` nor sets
SDK tracing attributes.

Secrets stay out of traces because the API key lives in the model client and is
not an attribute. A test records spans of a run that uses a key and asserts the
key is absent. Prompt and tool content can appear in spans, so the
documentation says tracing sends conversation content to the collector.

OTel packages are peer dependencies of the SDK, listed as optional in the Strands
package so adopters without tracing do not need them, and installed in the dev
backend.

### 10. Configuration schema

Under `genai.agents.<name>.strands`:

```yaml
genai:
  agents:
    support:
      type: strands
      strands:
        model:
          provider: bedrock # or open-responses
          bedrock:
            { region, modelId, profile?, maxTokens?, temperature?, topP? }
          openResponses:
            {
              apiKey (secret),
              modelId,
              baseUrl?,
              maxTokens?,
              temperature?,
              topP?,
            }
        state:
          type: database # or session-manager
          sessionManager:
            {
              storage: s3 | file,
              s3: { bucket, prefix?, region?, profile? },
              file: { directory },
            }
        runtime:
          type: in-process # or agentcore
          agentcore: { runtimeArn, region?, profile? }
        approval: { required: [], destructive: require, timeoutMinutes: 30 }
        tracing: { enabled: false }
```

The approval block follows the LangGraph keys so adopters can move between types.
A hand-written validator reads the block with `Config.getOptional*`, checks the
discriminated choices and the runtime/state combinations, and throws an error
naming `genai.agents.<name>.strands.<key>`. `config.d.ts` marks `apiKey` `@visibility secret`.

### 11. Authentication

The module adds no route and no principal handling. Backstage credentials arrive
in `stream`/`generate` options and are used for registry actions and peer agents
only. The Bedrock and AgentCore calls use the backend's AWS identity (default
chain or profile), as in LangGraph. The documentation lists the IAM permissions:
`bedrock:InvokeModel*` for Bedrock, `bedrock-agentcore:InvokeAgentRuntime` and
`bedrock-agentcore:GetAgentRuntime` for AgentCore, and `s3:GetObject`,
`PutObject`, `ListBucket`, `DeleteObject` on the state prefix for S3 state.

## Risks / Trade-offs

- **Zod and `openai` versions.** The SDK declares `zod ^4` and `openai ^6` as
  peers; the LangGraph package uses `zod ^3.25` and `openai ^7` in dev. A second
  Zod major in the workspace may break `yarn dedupe` or type checks.
  Mitigation: the first task is a spike that installs the SDK in the package and
  runs `yarn dedupe`, `yarn tsc` and the tests; fallbacks are `zod/v4` from
  3.25 if the SDK accepts it, or isolating Zod use to the Strands package.
- **SDK churn.** The SDK moved from 1.0 to 1.29 in months. Mitigation: pin a
  tested range, keep SDK imports inside `models/`, `state/`, `tools/`,
  `events/` and `tracing/`, and cover the event mapping with recorded sequences.
- **Interrupt persistence.** If the session manager does not save a snapshot
  with the pending interrupt, a restart loses the approval. Mitigation: explicit
  save on `stopReason: 'interrupt'`, and a test that restarts the agent
  between pause and resume.
- **Branch consistency.** Restoring an old snapshot while another request writes
  the same session can interleave latest pointers. LangGraph has the same
  property; the module accepts it and the backend already serialises runs per
  session in the UI flow.
- **AgentCore wire format.** The streamed response format is defined by the
  adopter's runtime code. Mitigation: the guide ships a reference agent and the
  mapper tolerates unknown event kinds by ignoring them.
- **Reduced remote capabilities.** Remote agents lack approval, branching, and
  Backstage actions. Documented, and enforced at startup.
- **LangChain dependency.** The tool bridge needs `@langchain/core` in a module
  that is otherwise Strands-only. Accepted for now (Decision 3).

## Spike outcomes (tasks 1.2 to 1.4)

Recorded against `@strands-agents/sdk` 1.29.0 (pinned `~1.29.0`).

- **Zod and `openai`.** The workspace already resolves `zod@4.6.7` for other
  packages, so the Strands package declares `zod ^4.5.4` and the LangGraph
  package keeps `zod ^3.25`. `yarn dedupe --check`, `yarn tsc:full` and the tests
  pass with both majors. No fallback is needed. The SDK peers `openai ^6`, the
  workspace resolves `openai@7` for LangGraph; the Strands package will declare
  its own `openai ^6` when the Open Responses provider is added (group 6), which
  adds a second `openai` major to the lockfile and nothing else.
- **Required peers.** Importing the SDK root needs `@modelcontextprotocol/client`
  and `@opentelemetry/api`, so the package lists both as dependencies, not
  optional peers. `@strands-agents/sdk/telemetry` additionally needs the OpenTelemetry
  SDK packages (`@opentelemetry/resources`, `sdk-trace-base`, `sdk-trace-node`,
  exporters). Those stay optional and are added with the tracing task (8.4).
  `S3Storage` is exported from `@strands-agents/sdk/session/s3-storage`, not the root.
- **Event sequences.** Recorded in `src/events/__fixtures__/` (text, tool,
  interrupt, resume, cancel). Text arrives as `modelStreamUpdateEvent` with a
  `modelContentBlockDeltaEvent` and `textDelta`; reasoning as `reasoningContentDelta`.
  A paused run has no `beforeToolCallEvent` in the stream: it emits
  `interruptEvent { interrupt }` then `afterInvocationEvent` and an
  `agentResultEvent` with `stopReason: 'interrupt'`. Tool announcements
  (`ToolEvent`) must therefore come from the `contentBlockEvent` that holds the
  `toolUse`, and results from `toolResultEvent`. A cancel ends with
  `stopReason: 'cancelled'` and a last message `Cancelled by user`.
- **Interrupt persistence.** The session manager saves the pending interrupt in
  `snapshot.data.interrupts` (with `pendingToolExecution`) on `AfterInvocationEvent`,
  with both `saveLatestOn: 'message'` and `'invocation'`. An agent built later
  over the same storage resumes from it. No explicit save is needed; task 5.2
  keeps a restart test as the guard.
- **Snapshot ids and branching.** The session manager writes only the `latest`
  pointer unless `snapshotTrigger` returns true; immutable snapshots then get
  UUIDv7 ids, listed in ascending order by `listSnapshotIds` (which excludes
  `latest`). Branching therefore needs `snapshotTrigger: () => true`, and
  `getCheckpointId('latest')` is the last listed id. The snapshot location is
  `{ sessionId, scope: 'agent', scopeId: agent.id }`, so the agent `id` must be
  set to a stable value (the Backstage agent name) or sessions will not restore.

## Migration Plan

Additive: new package at `0.1.0`, no change to existing packages, no data
migration. The package creates its own table through a knex migration on first
start. Rollback: remove the module from the backend; agents with `type: strands`
then report an unknown type, and the table can be dropped by hand.

## Open Questions

None blocking. The remote-runtime limits in Decision 8 are a spec delta added
with this design, for the requester to confirm in review of the PR. The spikes in
Risks (Zod and `openai` versions, interrupt persistence, event shapes) belong in
Tasks as the first items.
