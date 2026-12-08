# @alithya-oss/backstage-plugins-aws-genai-backend

## 0.10.1

### Patch Changes

- 41c780b: Internal restructuring of how a chat run is started and recorded. Chat behavior, the API and the stored conversations are unchanged.

## 0.10.0

### Minor Changes

- 1551bf1: Conversations can branch: a chat request can edit an earlier message or regenerate an answer, and the agent continues from the point that was edited. A database migration turns existing conversations into a single branch on start-up. Older messages can only be branched while the agent still holds their checkpoint, which needs persistent agent memory across restarts. Deploy the backend before the frontend.

### Patch Changes

- Updated dependencies [1551bf1]
- Updated dependencies [1551bf1]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.9.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.8.0

## 0.9.0

### Minor Changes

- fa01ee1: Agents can offer `suggestions` for an empty conversation and, with `followUps` enabled, up to three follow-up prompts after each answer, at the cost of one short extra model call. Deploy the backend before the frontend.

### Patch Changes

- Updated dependencies [fa01ee1]
- Updated dependencies [fa01ee1]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.8.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.7.0

## 0.8.0

### Minor Changes

- 45beb4b: Answers cite the TechDocs pages and catalog entities that the assistant's tools found, and the sources are stored with the conversation. Deploy the backend before the frontend.
- 45beb4b: The chat endpoint can pause a run for approval of a tool call and continue it from the user's answer. Requests, decisions and approved runs are logged and sent to the audit service as `tool-approval`. An approval that is not answered in time counts as denied, and a new message denies what is pending. Destructive actions an agent opts in now ask for approval by default.

### Patch Changes

- Updated dependencies [45beb4b]
- Updated dependencies [45beb4b]
- Updated dependencies [45beb4b]
- Updated dependencies [45beb4b]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.7.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.6.0

## 0.7.0

### Minor Changes

- b331965: The chat stream only sends the optional events a client asks for, keeps idle connections open with a comment every 15 seconds, and refuses a second run on a conversation that already has one in flight (409). Tool results are capped by `genai.chat.maxToolOutputBytes` (default 64 KiB) and stored reasoning by `genai.chat.maxReasoningChars` (default 16000). A database migration stores the order of reasoning, text and tool calls of each answer; it runs on start-up.

### Patch Changes

- Updated dependencies [b331965]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.6.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.5.1

## 0.6.0

### Minor Changes

- 8d3d365: Chat requests may carry the page the user is on. Entities are read with the user's own catalog permissions and the context is never saved in conversation history or titles. Entity annotations are shown to the agent only when listed in `genai.chatModal.contextAnnotations`. No breaking changes and no configuration is required.

### Patch Changes

- Updated dependencies [8d3d365]
- Updated dependencies [8d3d365]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.5.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.5.0

## 0.5.0

### Minor Changes

- 9350fad: Upgraded to `@langchain/core` 1.x. Breaking change: modules that add custom tools or agent types must also use `@langchain/core` 1.x. Bump the `@langchain/core` dependency of those modules to `^1.5.2` so that only one copy is installed.

### Patch Changes

- Updated dependencies [9350fad]
  - @alithya-oss/backstage-plugins-aws-genai-node@0.4.0

## 0.4.1

### Patch Changes

- dfd421a: Conversation history order is now stable when conversations share the same timestamp.

## 0.4.0

### Minor Changes

- 69b831f: Added routes to read and check the configured model, and to rename, pin and delete conversations. Peer agents now appear in the tool list. This release adds a database migration that runs on start-up (a pinned flag on stored conversations). Deleting a conversation is permanent.
- 69b831f: **BREAKING**: agents now discover their tools from the actions registry (all `backend.actions.pluginSources`) instead of a name list. The tool list and the Assistant page show each tool's real ID, title, description and attributes.

  What changed: `genai.agents.<name>.tools` can now be an object with `include`, `exclude` (globs on action IDs, such as `catalog:*`) and `attributes` (`readOnly`, `destructive`, `idempotent`). An agent without a filter gets every registry action except destructive ones and the actions of the `aws-genai` plugin, so it cannot call itself. The core search actions enabled by `genai.registerCoreActions` belong to `aws-genai`, so name them in `include` if you want them.

  Why it is breaking: an agent with neither `actions` nor `tools` used to get no registry actions and now gets all non-destructive ones. The search-index coverage endpoint is now computed from the discovered tools.

  Migration:

  - Replace `actions: [search-catalog]` with `tools: { include: ['aws-genai:search-catalog'] }`, using the IDs shown in the Assistant page tools popover.
  - To offer a destructive action, include it explicitly or set `tools.attributes.destructive: true`. It then starts switched off in each chat.
  - To let an agent use the `aws-genai` actions, such as `query-agent-<name>`, add `aws-genai:*` or the exact ID to `include`.
  - `tools` as a list of toolkit tools keeps working.
  - The old `actions` list still works for this release: each bare name maps to the one registry action ending in that name, with a deprecation warning. Unmatched or ambiguous names are skipped with a warning. If `tools` is an object, `actions` is ignored. `actions` is removed in the next release.

### Patch Changes

- Updated dependencies [69b831f]
- Updated dependencies [69b831f]
- Updated dependencies [69b831f]
- Updated dependencies [69b831f]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.4.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.3.0

## 0.3.0

### Minor Changes

- 49dd752: Added `GET /v1/agents/:agent/tools`, which lists the registered actions an agent's `genai.agents.<name>.actions` allowlist grants. `POST /v1/chat` now honours the optional `enabledActions` field: omitted keeps every granted action, an empty array runs without tools, and names the allowlist does not grant are ignored.
- 1d2eb1b: Conversation history for the Assistant page.

  - New routes, both scoped to the calling user: `GET /v1/conversations/:agent`
    lists the user's most recent conversations with the agent (newest first, titled,
    bounded at 50, optional `?limit=`), and `GET /v1/conversations/:agent/:sessionId`
    returns the stored turns in order with their tool invocations and an
    `interrupted` marker. A conversation the caller does not own answers 404.
  - New migration `20260901_conversation_history`: a nullable `title` on
    `chat_sessions` and a `chat_session_messages` table. It is additive and rolls
    back cleanly.
  - `POST /v1/chat` now stores the prompt and reply of a run for an authenticated
    end user. A run cancelled before any text stores nothing, a run that fails after
    some text is stored as interrupted, and a storage failure is logged without
    failing the run. The title comes from the first prompt and is never rewritten.
  - `POST /v1/chat` naming a conversation the caller does not own is refused with
    404, and an ended conversation with 409 (both stay readable). The refusal is now
    returned before the event stream starts instead of inside a 200 response.

- 5e2bb90: A chat run can now be restricted to a subset of the Backstage search indexes.

  The new `genai.search.indexes` block declares the indexes (`type`, `title` and
  the registry `actions` that read it). Unset, it defaults to the indexes the
  built-in actions cover: `software-catalog` and `techdocs`. The new
  `GET /v1/agents/:agent/search-indexes` route lists them and reports whether any
  action of the agent's allowlist covers each one.

  `POST /v1/chat` accepts `enabledSearchIndexes`. The restriction is applied to
  the tools handed to the agent: a tool whose indexes are all disabled is
  withheld, and the `types` argument of a tool that takes one is narrowed to the
  enabled indexes and made required. A request without the field behaves as
  before.

  `search-catalog` and `search-techdocs` now take an optional `types` input that
  defaults to the index each one searched before.

### Patch Changes

- Updated dependencies [3b0af82]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.3.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.2.2

## 0.2.1

### Patch Changes

- eafefee: Updated the Backstage dependencies to release 1.57.4.
- Updated dependencies [eafefee]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.2.1
  - @alithya-oss/backstage-plugins-aws-genai-node@0.2.1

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

### Patch Changes

- Updated dependencies [3a9791d]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.2.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.2.0
