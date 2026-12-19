## Why

The `aws-genai` plugin runs agents through the `AgentType` interface of
`aws-genai-node`. The only implementation today is `aws-genai-agent-langgraph`
(`langgraph-react`), so an adopter who builds on the Strands Agents SDK, the
agent framework AWS promotes for Amazon Bedrock and AgentCore, cannot use the
Assistant page, conversation history, tool approval or the other features
without writing their own agent type. The plugin already says it takes no stance
on how agents are implemented and offers `agentTypeExtensionPoint` for this
purpose. A Strands agent type is the next implementation to ship.

The Strands Agents TypeScript SDK (`@strands-agents/sdk`) reached 1.0 on
2026-04-30 and runs on Node.js, so the backend can host it without a Python
sidecar.

## What Changes

- Add a backend module package, `@alithya-oss/backstage-plugins-aws-genai-agent-strands`,
  next to `aws-genai-agent-langgraph`. It is a `createBackendModule` for
  `pluginId: 'aws-genai'`, `moduleId: 'agent-strands'`, which registers an
  `AgentTypeFactory` named `strands` through `agentTypeExtensionPoint`.
- The `strands` agent type implements `AgentType`: `stream` (chat events mapped
  to `ChatEvent`), `generate`, and the optional capabilities where the SDK
  allows them (`describeModel`, `checkModel`, `suggestFollowUps`, approval and
  checkpoint support). Capabilities the SDK cannot support are omitted, as the
  interface permits, and documented.
- Read per-agent configuration under `genai.agents.<name>.strands`, with a
  `config.d.ts` schema (model provider, model parameters, secrets marked
  `@visibility secret`). Model providers are Amazon Bedrock and Open Responses.
- Bridge Backstage actions and peer agents to Strands tools, so an agent can
  call the same registry actions and peers as a LangGraph agent, under the
  caller's credentials.
- Persist conversation state in the plugin database (default) or in a Strands
  session manager, per agent. Agents run in-process or on Amazon Bedrock
  AgentCore Runtime, per agent. Strands OpenTelemetry tracing is configurable.
- Add the new module to the workspace dev backend, docs
  (`workspaces/aws/docs/genai/`, with a Strands agent page like
  `langgraph-agent.md` and an update to `agent-types.md`) and the README.
- No change to existing agent types, routes, configuration or the frontend.

### Package shape

A new package, not a change inside `aws-genai-agent-langgraph` or the backend.
The backend package must not depend on the Strands SDK, so adopters who do not
use it do not install it. This follows the existing split (`agent-langgraph`,
`backend-module-brave-search`). It is a backend-only module.

### Interface constraint

`AgentTypeFactory.create(agentConfig, tools: ToolInterface[])` in
`aws-genai-node` passes tools as LangChain `ToolInterface`. Strands tools have a
different shape. The proposal assumes the Strands module converts the LangChain
tools it receives into Strands tools, which needs no change to `aws-genai-node`.
If the design shows that conversion loses information (schemas, approval
metadata, action IDs), a framework-neutral tool description would be added to
`aws-genai-node` as a separate, additive change. Design decides this.

## Capabilities

### New Capabilities

- `aws-genai/strands-agent`: the `strands` agent type, its configuration, tool
  bridging, streaming, persistence and the optional capabilities it supports.

### Modified Capabilities

None expected. If the design adds a neutral tool description to
`aws-genai-node`, the affected specs are named then.

## Design

A design document is needed. The change involves the Strands SDK to
`ChatEvent` stream mapping, tool conversion, tool approval and checkpoint
semantics (Strands has no LangGraph-style checkpointer, so branching and resume
need a decision), session persistence, and the config schema.

## Assumptions

- TypeScript SDK `@strands-agents/sdk` >= 1.0, pinned in the module, Node.js
  runtime only.
- Bedrock uses the AWS SDK default credential chain plus an optional
  `profile`, as in the LangGraph module.
- Agents select it with `type: strands`. With one agent type installed, the
  default selection in `DefaultAgentService` keeps working. With two, `type`
  is required, as today.
- New package versions start at `0.1.0`, with a `minor` changeset.

## Decisions From The Requester

1. Model providers: Amazon Bedrock and Open Responses (the open specification
   of the OpenAI Responses API, so any compatible endpoint). Ollama is out of
   scope for the first release.
2. Feature parity with LangGraph is required: tool approval, branching from a
   checkpoint, follow-up suggestions, model status. Where the SDK has no native
   support, the module implements it itself. Design must show how.
3. Conversation state: both the plugin database (default, as LangGraph) and a
   Strands session manager, selected per agent in configuration.
4. Hosting: both in-process and remote on Amazon Bedrock AgentCore Runtime,
   selected per agent in configuration.
5. Observability: in scope. Strands OpenTelemetry tracing is wired in and
   configurable, as the counterpart of the LangGraph Langfuse hook.
6. Package name confirmed: `@alithya-oss/backstage-plugins-aws-genai-agent-strands`.

These widen the scope: the package gains a model-provider abstraction (Bedrock,
Open Responses), a state backend abstraction (database, session manager), a
runtime abstraction (in-process, AgentCore Runtime) and tracing configuration.
The work is large enough that Tasks should group it into independent PRs, with
the in-process Bedrock agent on the database first.

7. Open Responses endpoints: OpenAI plus any compatible gateway, with the API
   key supplied through secret configuration only.
8. AgentCore Runtime: the module only calls an agent the adopter has already
   deployed. It does not deploy it. The documentation must give step-by-step
   instructions to deploy a Strands agent to AgentCore Runtime, and the
   configuration to point the module at it.
9. Version: `0.1.0` with a `minor` changeset.

## Open Questions

1. Tracing exporters: the answer "both" does not say which two. OTLP into the
   Backstage OpenTelemetry setup is assumed as one. Which is the other (for
   example, the AgentCore Runtime observability, or Langfuse like the LangGraph
   module)?

## Impact

- Code: new package `workspaces/aws/plugins/aws-genai-agent-strands`
  (module, agent type, config schema, tests, `report.api.md`, README).
  Possibly `aws-genai-node` if the design adds a neutral tool description.
- Dev setup: `workspaces/aws/packages/backend/src/index.ts` and an example
  agent in `app-config.yaml`.
- Docs: `workspaces/aws/docs/genai/` (including a step-by-step guide to deploy a Strands agent to AgentCore Runtime) and the plugin README.
- Dependencies: `@strands-agents/sdk` and its Bedrock provider dependencies. A
  workspace `yarn.lock` update and `yarn dedupe`.
- Changesets: `minor` for the new package.
- No breaking change. No change to frontend or existing public API reports.
