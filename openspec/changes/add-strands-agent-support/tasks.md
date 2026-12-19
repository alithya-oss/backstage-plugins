Requirement references name a requirement in `specs/aws-genai/<capability>/spec.md`:
`agent` = `strands-agent`, `models` = `strands-models`, `runtime` = `strands-runtime`,
`state` = `strands-state`, `tracing` = `strands-tracing`. All commands run from
`workspaces/aws` unless stated otherwise. The new package is
`plugins/aws-genai-agent-strands`.

Each group is one PR. Groups 1 to 4 are the first release path (in-process Bedrock
agent on the database) and must merge in order. Groups 5 to 8 depend on group 4 and
are independent of each other. Group 9 closes the change.

## 1. Spikes and package scaffold

Covers the risks in `design.md`. Nothing else starts until the spikes settle.

- [x] 1.1 Scaffold `plugins/aws-genai-agent-strands` as a backend module package
      (`backstage.role: backend-plugin-module`, version `0.1.0`, Apache 2.0 headers),
      modelled on `aws-genai-agent-langgraph`. Verify the package appears in
      `yarn tsc:full`.
- [x] 1.2 Spike: add `@strands-agents/sdk` and run `yarn dedupe`, `yarn tsc` and the
      tests. Record the outcome for the `zod` (`^4` vs `^3.25`) and `openai` (`^6` vs
      `^7`) peer versions and apply the fallback from `design.md` if needed. Verify
      `yarn dedupe --check` exits 0.
- [x] 1.3 Spike: with a throwaway script, record the SDK event sequences for a text
      turn, a tool call, an interrupt and a cancel; save them as test fixtures. Pin
      the tested SDK version range in `package.json`.
- [x] 1.4 Spike: confirm that the session manager saves the pending interrupt in the
      snapshot, and which `saveLatestOn` setting does it. Record the answer in
      `design.md` Risks.
- [x] 1.5 Run `yarn fix --publish` and `yarn dedupe`; commit `package.json` and
      `yarn.lock`.

## 2. Configuration and module wiring

Covers _Strands agent type registration_ and _Agent configuration schema_.

- [x] 2.1 Add `config.d.ts` for `genai.agents.<name>.strands` (`model`, `state`,
      `runtime`, `approval`, `tracing`), with `apiKey` marked `@visibility secret`,
      and list it in `package.json` `configSchema`. Verify with a test that the schema
      file is exported.
- [x] 2.2 Add the hand-written validator in `src/config/`: discriminated choices,
      runtime/state combinations, and errors that name
      `genai.agents.<name>.strands.<key>`. Verify with tests for each invalid case in
      _Agent configuration schema_ (unknown provider, missing model id, incompatible
      combination).
- [x] 2.3 Add `src/module.ts` (`pluginId: 'aws-genai'`, `moduleId: 'agent-strands'`)
      registering the `strands` factory through `agentTypeExtensionPoint`, and
      `src/index.ts`. Verify with a test that the factory name is `strands` and that
      an invalid agent fails startup with the agent name.
- [x] 2.4 Add the approval glob matching copy (`requiresApproval`) in
      `src/approval/`. Verify with tests mirroring the LangGraph cases.

## 3. In-process Bedrock agent, streaming and generation

Covers _Amazon Bedrock model provider_, _In-process runtime_, _Streaming chat
events_ and _Non-streaming generation_.

- [x] 3.1 Build the Bedrock model once per agent in `src/models/` (region, model id,
      inference parameters, credential chain or `profile`). Verify with tests that
      parameters and profile reach the SDK model.
- [x] 3.2 Add the event mapper in `src/events/` from the recorded fixtures (task 1.3):
      `ResponseEvent` first, text, reasoning, tool and tool result, done, cancelled
      and error events, plus the `SourceEvent` rules copied from the LangGraph
      transform with one test per rule. Verify the _Streaming chat events_ scenarios.
      Note: the LangGraph transform emits no `SourceEvent`; the backend derives
      sources from `ToolResultEvent` for every agent type
      (`extractSources`), so the mapper has no source rules to copy.
- [x] 3.3 Add the error mapper that reduces provider errors to status and reason and
      never includes credentials or headers. Verify with a test that a secret in the
      error is absent from the `ErrorEvent`.
- [x] 3.4 Add `StrandsAgentType.stream` and `generate` (in-process): an agent per call,
      abort signal wired to `agent.cancel()`, `responseFormat` through
      `structuredOutputSchema`. Verify the _Non-streaming generation_ and cancellation
      scenarios.
- [x] 3.5 Add `describeModel` and `checkModel` (never throws). Verify the available
      and unavailable scenarios in _Follow-ups and model status_.
- [x] 3.6 Add `suggestFollowUps` (one call, JSON parse, `[]` on failure, aborted by the
      signal). Verify the scenarios in _Follow-ups and model status_.

## 4. Database state and tools

Covers _Conversation state in the plugin database_ and _Tool bridging under the
caller's credentials_. After this group a Bedrock agent can chat, use tools and keep
history.

- [x] 4.1 Add the knex migration for `aws_genai_strands_snapshots` and
      `DatabaseSnapshotStorage` implementing the SDK `SnapshotStorage` (list, load,
      save, latest pointer, session-scoped queries). Verify on SQLite with tests
      for isolation between sessions and persistence across a new storage instance.
- [x] 4.2 Wire `SessionManager` over the database storage as the default state, with
      the startup capability check table. Verify that a second `stream` call with the
      same session id sees the first turn.
- [x] 4.3 Bridge registry actions to Strands tools under the caller's credentials and
      signal. Verify with a test that two concurrent callers get their own
      credentials.
- [x] 4.4 Bridge peer agents as `query-agent-<name>` tools. Verify the tool name and
      single `query` input.
- [x] 4.5 Convert LangChain `ToolInterface` toolkit tools (name, description, schema,
      `invoke` with `configurable.credentials`). Verify that an unconvertible schema
      is skipped and logged with name and reason.
- [x] 4.6 Add the example agent to `app-config.yaml` and the module to
      `packages/backend/src/index.ts`. Verify the backend starts with
      `yarn start` in dev (manual) and `yarn tsc:full` passes.

## 5. Tool approval and branching

Covers _Tool approval parity_ and _Branching from a checkpoint_.

- [x] 5.1 Add the `BeforeToolCallEvent` approval hook (interrupt with `expiresAt`;
      refusal when not interactive). Verify the pause scenarios in _Tool approval
      parity_.
- [x] 5.2 Map interrupts to `ApprovalRequestEvent` and `DoneEvent { finishReason:
'approval' }`, and save the snapshot explicitly when a run stops on an
      interrupt (task 1.4). Verify with a test that restarts the agent between pause
      and resume. (No explicit save was added: the session manager already saves
      the interrupt on `AfterInvocationEvent`, as the spike in 1.4 found, and the
      restart test is the guard.)
- [x] 5.3 Implement resume: map `AgentApprovalDecision` to `InterruptResponseContent`,
      denial texts as LangGraph, expiry. Verify the approve, reject, expired and
      superseded scenarios.
- [x] 5.4 Implement `getPendingApprovals` from the latest snapshot without building an
      agent. Verify that no model call happens.
- [x] 5.5 Implement `getCheckpointId`, `hasCheckpoint` and `stream` with
      `checkpointId` (restore snapshot, save as new latest, refuse unknown ids before
      any model call). Verify the _Branching from a checkpoint_ scenarios, including
      that the original branch stays addressable.

## 6. Open Responses provider

Covers _Open Responses model provider_. Independent of groups 5, 7 and 8.

- [x] 6.1 Build `OpenAIModel` (`baseUrl`, `apiKey`, model id, inference parameters)
      in `src/models/`. Verify with tests for the default OpenAI endpoint and a
      custom `baseUrl`.
- [x] 6.2 Verify the API key comes only from secret configuration and never appears in
      errors, logs or `describeModel`. Verify with tests for each of the three.
- [x] 6.3 Extend `describeModel`, `checkModel` and the config validator for
      `provider: open-responses`. Verify the scenarios in _Open Responses model
      provider_.

## 7. Session manager state (S3 and file)

Covers _Strands session manager state_. Independent of groups 6 and 8.

- [x] 7.1 Build S3 and file storages from `state.sessionManager` in `src/state/`
      with the capability table. Verify with tests on the file storage and with a
      mocked S3 client.
- [x] 7.2 Fail startup naming the capability for any storage that cannot list or load
      snapshots, or that lacks `interrupts`. Verify with a test using a stub storage.
- [x] 7.3 Verify approval and branching on the file storage (reuse the group 5 tests
      parameterised on storage).
      Group 5 is not merged yet, so the interrupt and snapshot-branch behaviour
      is verified at the SDK session manager level on the file storage
      (`src/state/storage.test.ts`); rerun the group 5 tests on it once they land.

## 8. AgentCore Runtime and tracing

Covers _Amazon Bedrock AgentCore Runtime_, _Remote runtime capabilities_ and
_OpenTelemetry tracing over OTLP_. Independent of groups 6 and 7.

- [x] 8.1 Add the remote `AgentType` in `src/remote/` using
      `InvokeAgentRuntimeCommand` with the Backstage session id, abort on signal, and
      a mapper to `ChunkEvent`, `ToolEvent`, `ToolResultEvent`, `ErrorEvent` and
      `DoneEvent` that ignores unknown event kinds. Verify with a mocked client.
- [x] 8.2 Enforce the remote limits at startup (`tools`, `peerAgents`, `state` refused
      for `agentcore`, naming the key) and omit the unsupported capabilities. Verify
      the _Remote runtime capabilities_ scenarios.
- [x] 8.3 Add remote `describeModel` and `checkModel` (read-only `GetAgentRuntime`).
      Verify that no create, update or delete command is ever sent.
- [x] 8.4 Add tracing setup: use an existing tracer provider if registered, otherwise
      `setupTracer({ exporters: { otlp: true } })`, nothing when disabled; OTel
      packages as optional peer dependencies. Verify the three cases in _OpenTelemetry
      tracing over OTLP_ and that an API key is absent from recorded spans.

## 9. Documentation, changeset and API report

Covers _Packaging and documentation_ and _AgentCore deployment guide_.

- [x] 9.1 Add `workspaces/aws/docs/genai/strands-agent.md` (configuration reference,
      models, state, runtimes, tracing, IAM permissions, the tracing data warning)
      and update `agent-types.md` and the plugin README.
- [x] 9.2 Add the step-by-step AgentCore Runtime deployment guide with the reference
      Strands agent whose wire format the module maps (task 8.1).
- [x] 9.3 Add the package README and a `minor` changeset for
      `@alithya-oss/backstage-plugins-aws-genai-agent-strands`.
- [ ] 9.4 Run `yarn fix --publish`, `yarn dedupe`, `yarn tsc`,
      `yarn build:api-reports:only --ci`, `yarn lint`, `yarn prettier --check` and
      `CI=true yarn test` for the workspace, and fix findings. Commit `report.api.md`.
