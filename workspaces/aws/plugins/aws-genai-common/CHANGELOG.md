# @alithya-oss/backstage-plugins-aws-genai-common

## 0.9.0

### Minor Changes

- 1551bf1: Chat requests can start a new branch of a conversation, and stored turns carry their id, the turn they follow and whether a branch can start at them.

## 0.8.0

### Minor Changes

- fa01ee1: Answers can be followed by suggested follow-up prompts. A chat request can ask for them.

## 0.7.0

### Minor Changes

- 45beb4b: Answers can cite sources. A chat request can ask for them, and stored conversations keep them with the answer.
- 45beb4b: Chat requests can answer a run that paused for approval of a tool call, and the stream can carry the approval request. Stored tool calls keep the state of their approval.

## 0.6.0

### Minor Changes

- b331965: Chat requests can declare the optional events they understand, and the stream can now carry the model's reasoning and an explicit end-of-run marker. Stored answers can keep reasoning, text and tool calls in the order they were produced.

## 0.5.0

### Minor Changes

- 8d3d365: Chat requests accept an optional page context. No breaking changes.

## 0.4.0

### Minor Changes

- 69b831f: Added model status information, a pinned flag on conversations and a tool kind to distinguish actions from peer agents.
- 69b831f: Tools now report their registry ID, source plugin and attributes (read-only, destructive, idempotent).

## 0.3.0

### Minor Changes

- 3b0af82: Added the shared contract for per-run scoping and tool outcomes. Every addition is
  optional, so an existing caller keeps compiling and an existing client keeps
  behaving as before.

  `ChatRequest` gains three optional fields:

  - `enabledActions` — names of the agent's configured actions the run may use.
    Omitted means every action the agent's allowlist grants, an empty array means
    none.
  - `enabledSearchIndexes` — types of the search indexes the run's tools may read.
    Omitted means no restriction, an empty array withholds every search tool.
  - `toolResults` — declares the caller understands the new outcome event.

  `EventSchema` gains a `ToolResultEvent` (`id`, `output`, `isError`) and an optional
  `id` on `ToolEvent`, so a client can fill an invocation it already showed instead
  of showing it twice. Because `EventSchema` is a strict discriminated union that
  throws on an unknown `type`, the backend emits neither unless the request set
  `toolResults` — a client that does not set it receives exactly the four event
  shapes it received before.

  New payload types back the tool and search index catalogues and the conversation
  history: `AgentToolDescriptor`, `SearchIndexDescriptor`, `ConversationSummary`,
  `ConversationTurn`, `ToolInvocation` and `ConversationRole`.

## 0.2.1

### Patch Changes

- eafefee: Updated the Backstage dependencies to release 1.57.4.

## 0.2.0

### Minor Changes

- 3a9791d: Introduce the AWS Generative AI plugins, a fork of the `@aws/genai-plugin-for-backstage` packages from [awslabs/backstage-plugins-for-aws](https://github.com/awslabs/backstage-plugins-for-aws/tree/main/plugins/genai).

  The plugins let you build conversational AI assistants inside Backstage, backed by configurable agents that can call Backstage backend plugins as tools. A LangGraph agent implementation supporting Amazon Bedrock, OpenAI and Ollama is included.

  Adopters coming from the upstream packages should update their imports:

  - `@aws/genai-plugin-for-backstage` → `@alithya-oss/backstage-plugins-aws-genai`
  - `@aws/genai-plugin-for-backstage-common` → `@alithya-oss/backstage-plugins-aws-genai-common`
  - `@aws/genai-plugin-for-backstage-node` → `@alithya-oss/backstage-plugins-aws-genai-node`
  - `@aws/genai-plugin-for-backstage-backend` → `@alithya-oss/backstage-plugins-aws-genai-backend`
  - `@aws/genai-plugin-langgraph-agent-for-backstage` → `@alithya-oss/backstage-plugins-aws-genai-agent-langgraph`

  Configuration keys, the `genai` plugin ID and the public API are unchanged.
