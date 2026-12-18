# Design: LangChain / LangGraph 0.x to 1.x upgrade (AWS GenAI plugins)

Status: DECISIONS CONFIRMED (see `decisions.md`). Base branch: `origin/main` (22232ac8), which already contains #301 and its `better-sqlite3` resolution; this change removes it.
Worktree: `.worktrees/aws-genai-langchain-1x/workspaces/aws`. Rebase it onto `origin/main` before implementing.
Method: every version and API claim below was checked against the npm registry on 2026-11 and by installing the candidate set in a scratch directory (`npm i --ignore-scripts`, then reading the shipped `.d.ts` and `.js`). Nothing was executed against the plugin code. Items that need a runtime check are tagged **[SPIKE]** and become the first implementation step.

## 1. Overview

The `aws-genai-agent-langgraph` module is the only code that talks to LangChain/LangGraph runtime APIs. `aws-genai-node` and `aws-genai-backend` only use the `ToolInterface` / `StructuredToolInterface` types from `@langchain/core/tools`. The upgrade moves the whole stack to one coherent 1.x set, removes the `better-sqlite3` resolution that PR #301 added, and keeps the adopter-facing `app-config` schema and the stream events consumed by the backend and Assistant UI unchanged.

The change is mostly dependency bumps plus four code edits in the agent module (`prompt` option, `checkpointer` option, token extraction in the stream transform, Bedrock constructor typing). The riskiest parts are runtime behaviours that types cannot prove: stream event payload shapes, resuming conversations stored by 0.x checkpointers, and Bedrock `profile` credentials.

Technology stack (locked on approval): TypeScript, Node 22/24/26 runtime, LangChain.js 1.x (`@langchain/core`), LangGraph.js 1.x, Jest via `backstage-cli`, Yarn 4 workspace.

## 2. Target versions

All from the npm registry (latest dist-tag on the check date), and installed together in one tree with no peer conflicts and a single `@langchain/core` copy.

| Package                                    | Current                            | Target                                | Why / constraint                                                                                                                                                                   |
| ------------------------------------------ | ---------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@langchain/core`                          | `^0.3.58`                          | `^1.5.2`                              | Needed by `@langchain/aws@1.5.3` (peer `^1.5.0`) and `@langchain/openai@1.8.6` (peer `^1.5.1`). Node `>=20`.                                                                       |
| `@langchain/langgraph`                     | `0.2.74` (pinned)                  | `^1.7.7`                              | Peers: `@langchain/core ^1.3.4`, `zod ^3.25.32 \|\| ^4.2.0`. Node `>=18`.                                                                                                          |
| `@langchain/langgraph-checkpoint`          | transitive                         | `^1.2.3` (transitive, do not declare) | Peer `@langchain/core ^1.1.48`. Pulled by langgraph.                                                                                                                               |
| `@langchain/langgraph-checkpoint-sqlite`   | `^0.1.5`                           | `^1.1.1`                              | Depends on `better-sqlite3 ^12.10.0`. Peers `core ^1.1.44`, `checkpoint ^1.2.0`.                                                                                                   |
| `@langchain/langgraph-checkpoint-postgres` | `^0.0.5`                           | `^1.2.0`                              | Depends on `pg ^8.12.0`. Peers `core ^1.1.44`, `checkpoint ^1.2.0`.                                                                                                                |
| `@langchain/aws`                           | `0.1.10` (pinned)                  | `^1.5.3`                              | Node `>=20`. Peer `core ^1.5.0`.                                                                                                                                                   |
| `@langchain/openai`                        | `^0.5.11`                          | `^1.8.6`                              | **Node `>=22`**. Peer `core ^1.5.1`. Bundles `openai ^7`.                                                                                                                          |
| `@langchain/ollama`                        | `^0.2.4`                           | `^1.3.1`                              | Node `>=20`. Peer `core ^1.0.0`.                                                                                                                                                   |
| `@langchain/core` (node, backend)          | `^0.3.58`                          | `^1.5.2`                              | Must be the same major as the agent module, or tools cross a type boundary.                                                                                                        |
| `langfuse-langchain`                       | `^3.29.1`                          | `^3.39.2` (see decision 2)            | Only imports `@langchain/core/*` (checked in `lib/index.cjs.js`). Declared peer `langchain <0.4.0` is not used at runtime, expect a yarn peer warning only.                        |
| `zod` (agent module)                       | `^3.23.8`                          | `^3.25.76`                            | langgraph peer needs `>=3.25.32`. Resolves to the same `zod@3.25.76` already in `yarn.lock`. Core 1.x and openai bring their own `zod@4`, no conflict (installed tree shows both). |
| `better-sqlite3` resolution                | `"^12.0.0"` in root `package.json` | **removed**                           | Checkpoint-sqlite 1.1.1 asks for `^12.10.0` itself (resolves 12.11.1, engines `20 \|\| 22 \|\| 23 \|\| 24 \|\| 25 \|\| 26`).                                                       |
| `packages/backend` `better-sqlite3`        | `^12.0.0`                          | `^12.10.0`                            | Keep the dev app on the same range so the lockfile holds one entry.                                                                                                                |
| `@types/better-sqlite3`                    | `^7.6.11`                          | `^7.6.12`                             | Matches the checkpointer's own dev range.                                                                                                                                          |
| `langchain` (the `createAgent` package)    | not used                           | `^1.6.10` only if decision 1 = B      | Peer `core ^1.5.2`, depends on `langgraph ^1.7.5`.                                                                                                                                 |

Node compatibility: the strictest engine in the set is `@langchain/openai` (`>=22`). The workspace `engines` is `22 || 24` and the CI matrix is 24 and 26 per the user's earlier request. Node 26 is not listed in `package.json` engines today. That is outside this task, but note it: the upgrade does not make it worse, and `better-sqlite3 12.11.1` declares Node 26 support.

Yarn will print peer warnings (`langfuse-langchain` wants `langchain`). They are warnings, not errors. Do not add `langchain` just to silence them.

## 3. Breaking API changes that affect this code

### 3.1 `createReactAgent` (`LangGraphReactAgentType.stream` and `.generate`)

- Location: still exported from `@langchain/langgraph/prebuilt` in 1.7.7 (checked in `dist/prebuilt/index.d.ts`). It is marked `@deprecated`, "moved to the `langchain` package as `createAgent`". The old import keeps working through 1.x.
- `messageModifier` is deprecated and `stateModifier` too. Replace with `prompt`. The trimming function in `stream()` takes `(state, config)` in the new signature, so it must read `state.messages` instead of receiving the array directly. It must return `BaseMessageLike[]`. The existing trimming and "two human messages in a row" logic is unchanged apart from that.
- `checkpointSaver` still exists, but `checkpointer` is the primary name. Use `checkpointer`.
- `responseFormat` (used by `generate()`) accepts a zod type, a `StructuredResponseSchemaOptions`, or a plain JSON schema object. Our option type is `Record<string, any>`, which stays valid. The model must support `withStructuredOutput`. **[SPIKE]** run one `generate()` with `responseFormat` on Bedrock and OpenAI, since the structured output path changed internally.
- Result of `agent.invoke`: `{ messages, structuredResponse }` unchanged. Our `finalState.messages.slice(messages.length)` logic is unchanged.
- `configurable: { thread_id, credentials }` unchanged. `recursionLimit` and `signal` unchanged.

### 3.2 Message and stream event shapes (`util/transform.ts`)

- `streamEvents(..., { version: 'v2' })` is still supported. LangGraph 1.7 adds `version: 'v3'` (protocol events). Do not adopt it. Keep `v2`, so `StreamEvent` from `@langchain/core/tracers/log_stream` (export still present in core 1.5.2) and the `on_chat_model_stream`, `on_chat_model_end`, `on_tool_start` names stay the same.
- `AIMessageChunk.content` can be an array of content blocks (reasoning, text, tool_use). Today the code does `content.toString()`, which prints `[object Object]` for arrays. Core 1.x exposes a `.text` getter (confirmed in `messages/base.d.ts`). Change the token extraction to `msg.text`. Behaviour for plain string content is identical.
- `msg.tool_call_chunks?.length` check stays valid.
- `on_tool_start` payload: `data.input.input` is correct only for `Tool` subclasses whose schema is `{ input?: string }` (our `InvokeAgentTool`). For `DynamicStructuredTool` (Backstage actions) `data.input` is the parsed object, so `.input.input` is `undefined`. This is existing behaviour and not part of the upgrade. **[SPIKE]** record what the UI shows today and keep it as-is; list as a backlog item, not a fix here.
- Default `outputVersion` of messages stays `v0` in core 1.x, so `content` shapes do not silently change. Do not set `LC_OUTPUT_VERSION`.

### 3.3 Checkpointers (`createCheckpointer`)

- `MemorySaver` and `BaseCheckpointSaver` are still exported from `@langchain/langgraph` (checked). Unchanged.
- `PostgresSaver.fromConnString(connString)` and `await saver.setup()` exist in 1.2.0 with the same signatures. Unchanged. `setup()` is idempotent and runs the schema migrations, so it upgrades the tables created by 0.0.5.
- `SqliteSaver.fromConnString(path)` exists in 1.1.1. `setup()` is `protected` and called lazily. Our code does not call it. Unchanged.
- Risk, **[SPIKE]**: resuming a thread whose checkpoints were written by `0.0.5` / langgraph 0.2 with the 1.x stack. Test with a Postgres fixture seeded by the old versions (one thread with human, AI and tool messages), then run one more turn. If this fails, the fallback is documented guidance to clear the checkpoint tables, which falls under decision 3.
- Existing issues seen, not changed here: the SQLite branch uses `:memory:` and ignores the Backstage database file, and the Postgres connection string is built without URL-encoding the password. Both go to the backlog.

### 3.4 Tool definitions

- `DynamicStructuredTool` with `schema: action.schema.input`: the Backstage actions registry gives a JSON Schema object. Core 1.x accepts JSON Schema for `schema`, so no zod conversion is needed. **[SPIKE]** `func`'s `input` type narrows differently in 1.x, so the `as JsonObject` cast stays.
- `Tool` base class (`InvokeAgentTool`) still exists in `@langchain/core/tools`, with `_call(query: string)`. Its `schema` is still the `{ input?: string }` effect. `name` and `description` as `public readonly` overrides compile today. **[SPIKE]** confirm under `tsc` against 1.x. If the property overrides conflict with the base class, replace them with `get name()` and `get description()` accessors.
- `ToolInterface` / `StructuredToolInterface` types exist in core 1.x. They are part of the public API of `aws-genai-node` (`AgentTypeFactory.create`, `agentToolExtensionPoint.addTools`). See section 5.

### 3.5 Chat models

- `ChatBedrockConverse` (`@langchain/aws` 1.5.3): constructor still takes `profile`. `ChatBedrockConverseInput` extends `Partial<DefaultProviderInit>` and the constructor passes `profile` (and `filepath`, `ignoreCache`, `roleArn`, ...) to `defaultProvider(...)` when no explicit credentials are given (read in `dist/chat_models.js`). The adopter-facing `profile` option therefore keeps working, with SSO and `credential_process` profiles. Option names `model`, `region`, `streaming`, `temperature`, `maxTokens`, `topP` are unchanged. New precedence to know: a bearer token (`AWS_BEARER_TOKEN_BEDROCK`, or `BEDROCK_AWS_ACCESS_KEY_ID` + `BEDROCK_AWS_SECRET_ACCESS_KEY` env vars) wins over `profile` if present in the process env. Document this in the README. **[SPIKE]** one real call with an SSO profile.
- `ChatOpenAI` (1.8.6): `configuration.baseURL`, `apiKey`, `streaming`, `temperature`, `maxTokens`, `topP` are unchanged. `modelName` is still accepted as an alias of `model`. Use `model` in new code. Requires Node `>=22`.
- `ChatOllama` (1.3.1): `model`, `baseUrl`, `streaming`, `temperature`, `topP` unchanged. `maxTokens` is not passed today, so nothing changes.
- `agentModel.getName()` is used in a log line and still exists on `BaseChatModel`.

### 3.6 Token counting and trimming (`util/modifier.ts`)

- `trimMessages`, `encodingForModel` (`@langchain/core/utils/tiktoken`), `MessageContent`, `MessageContentText` are all still exported from core 1.5.2 (export map checked). The custom `tiktokenCounter` stays as is.
- `strTokenCounter` throws for non-text content blocks (for example reasoning blocks from Bedrock). With 1.x models this can happen more often. Not an upgrade requirement. Backlog.

### 3.7 Langfuse (`buildCallbackHandler`)

- `langfuse-langchain@3.39.2` extends `BaseCallbackHandler` from `@langchain/core/callbacks/base` and imports `@langchain/core/messages`. Both exist in core 1.5.2, so the handler loads and type-checks against 1.x. Constructor stays `{ baseUrl, publicKey, secretKey, flushAt, sessionId, userId, ... }`, our config mapping is unchanged.
- `buildCallbackHandler` returns `CallbackHandler[]`. Callbacks in the 1.x `BaseCallbackHandler` have the same hook names, so this type is fine.
- **[SPIKE]** one trace end to end against a Langfuse instance (or a local docker one) to confirm generation, tool and session grouping show up. The type check does not prove that.
- The Jest crash from `langfuse-core`'s dynamic import is unchanged. Keep `jest.mock('langfuse-langchain', ...)` in `LangGraphReactAgentType.test.ts`.
- The alternative, `@langfuse/langchain@6.2.0`, needs Node `>=22`, OpenTelemetry peers (`@opentelemetry/api`, `core`, `sdk-trace-base`, OTLP exporters) and `@langfuse/otel`. Its handler takes no keys. Credentials come from a `LangfuseSpanProcessor` registered on a global tracer provider. That changes the config model and may collide with an adopter's own OTel setup. See decision 2.

## 4. Changes by package

`plugins/aws-genai-agent-langgraph` (the main change)

- `package.json`: versions per section 2. Keep exact-pin style only where it is today? Today `@langchain/aws` and `@langchain/langgraph` are pinned exactly. Move both to caret ranges so the set resolves together.
- `src/LangGraphReactAgentType.ts`: `messageModifier` to `prompt` (state-based), `checkpointSaver` to `checkpointer`, `modelName` to `model` for OpenAI. Isolate agent creation in one private method `createAgent(tools, options)` so decision 1 option B touches one place.
- `src/util/transform.ts`: token from `msg.text`.
- `src/LangGraphReactAgentType.test.ts`: no behaviour change expected. Add a transform test (see section 7).
- `README.md`: Node version note, Bedrock credential precedence note.
- `config.d.ts`: no change in this task. Seen but out of scope: it nests `memory`, `recursionLimit`, `langfuse` under `genai` while the code reads `genai.langgraph.*`, and declares `langfuse.baseUrl` as `number`. Backlog, unless the user wants it now (decision 3).

`plugins/aws-genai-node`

- `package.json`: `@langchain/core` to `^1.5.2`. `report.api.md` regenerates (`yarn build:api-reports`) because the exported types reference core 1.x. No source change.

`plugins/aws-genai-backend`

- `package.json`: `@langchain/core` to `^1.5.2`. Source: `Toolkit.ts` uses `tool.getName()`, present in 1.x. `Agent.ts` and `plugin.ts` only use the `ToolInterface` type. No source change expected, `tsc` is the check. `report.api.md` regenerates.

`plugins/aws-genai-common` and `plugins/aws-genai` (frontend): no LangChain imports, `ChatEvent` shape is produced by `ResponseTransformStream` and does not change. No change.

Workspace root `package.json`: remove `"better-sqlite3": "^12.0.0"` from `resolutions`. Regenerate `yarn.lock` with `yarn install`. Check the lock has no remaining `better-sqlite3@^11` entry.

`.changeset`: three changesets (agent-langgraph, node, backend), written for adopters. 0.x packages: a minor bump is the breaking-change signal. Text for node and backend must state that custom tools must now use `@langchain/core` 1.x.

## 5. Impact on adopters

- Public types: `AgentTypeFactory.create(agentConfig, tools: ToolInterface[])` and `agentToolExtensionPoint.addTools(...StructuredToolInterface[])` come from `@langchain/core`. An adopter module that builds tools with core 0.3 will get a type mismatch and, with two core copies, runtime `instanceof` failures. That is a breaking change for anyone writing custom tools or custom agent types. Mitigation is a changeset with migration steps (bump `@langchain/core` to `^1`), and keeping core as a regular dependency so yarn reports duplicates.
- `app-config` schema: no key is added, removed or renamed in the recommended plan. Existing configs keep working.
- Runtime: `@langchain/openai` requires Node 22+. Adopters on Node 20 must stay on the old release.
- Stored conversation checkpoints: see 3.3 risk.
- Langfuse server: `langfuse-langchain` 3.x talks to the same Langfuse API as before. No server change if we keep it.

## 6. Error handling

No new failure paths are introduced. Existing behaviour is kept and listed here so the implementer does not change it:

| Operation                                   | Failure                                  | Recoverable          | Caller gets                                                            | Log                                            |
| ------------------------------------------- | ---------------------------------------- | -------------------- | ---------------------------------------------------------------------- | ---------------------------------------------- |
| `fromConfig`: no model block configured     | `Error('No agent model configured')`     | Fatal for that agent | rejected promise from `create`                                         | none here, backend logs agent creation failure |
| `fromConfig`: Postgres `setup()` fails      | driver error                             | Fatal for that agent | rejected promise                                                       | none here                                      |
| `createCheckpointer`: unsupported db client | `Error('Unsupported database client X')` | Fatal                | rejected promise                                                       | none                                           |
| `stream`: model or tool error mid-stream    | error from the runnable                  | Fatal for the stream | `controller.error(error)`, except message `'Abort'` which is swallowed | none here                                      |
| `generate`: no output messages              | `Error('No output messages found ...')`  | Fatal for the call   | rejected promise                                                       | `logger.error`                                 |
| `checkModel`: network error or non-2xx      | caught                                   | Recoverable          | `status: 'unreachable'` with a generic message, no secrets             | none                                           |

Upgrade-specific handling: a Langfuse construction failure must not break chat. Today `new CallbackHandler(...)` is not wrapped. Do not change this in the upgrade, record in backlog.

Input validation: the module reads only `Config` values through `config.getString/getOptional*`, which throw on a wrong type. The upgrade adds no new external input. `messagesMaxTokens` stays required, others optional.

Invariant ownership: "all packages share one `@langchain/core` major" is enforced by dependency ranges in the three `package.json` files and checked in CI by `yarn install --immutable` plus `yarn tsc:full`. It cannot be enforced at runtime.

## 7. Testability and verification plan

Unit (Jest, no network):

- Existing `LangGraphReactAgentType.test.ts` (model status) must pass unchanged.
- New `util/transform.test.ts`: feed `ResponseTransformStream` hand-built `StreamEvent` objects: string content, array content with text blocks, tool-call chunks (skipped), `on_chat_model_end`, `on_tool_start` for `Tool`. Asserts `ChatEvent` output. This pins the contract with the backend and UI.
- New test for the `prompt` trimming function (exported or exercised through a small extracted function `createPromptModifier`), covering trimming and the "two human messages" removal.
- New test building `LangGraphReactAgentType` with a fake chat model (`FakeListChatModel` / `FakeStreamingChatModel` from `@langchain/core/utils/testing`) and `MemorySaver`, run `stream()` and `generate()` and assert events and output. This is the main guard that `createReactAgent` options still work.

Integration, manual or gated by env (not in CI by default):

- **[SPIKE]** Postgres checkpoint resume from 0.x-written data.
- **[SPIKE]** Bedrock with `profile` (SSO), OpenAI-compatible endpoint, Ollama: one streamed turn with a tool call each.
- **[SPIKE]** Langfuse trace.
- **[SPIKE]** `responseFormat` structured output.

Static: `yarn tsc:full`, `yarn lint`, `yarn build:api-reports`, `yarn knip` if `bcp.json` enables it, all from the workspace dir. Install check: `yarn install --immutable` after removing the resolution, then `yarn why better-sqlite3` shows only `^12.10.0` ranges. Node 24 and 26: `node -e "require('better-sqlite3')"` against the installed tree (prebuilt binary or source build) on both versions.

## 8. Implementation order (after approval)

1. Spike branch step: bump dependencies in all three packages, remove the resolution, `yarn install`, get `tsc:full` green, record every type error against this document.
2. Code edits from section 4.
3. Tests from section 7, then the manual checks.
4. API reports, changesets, README, then PR from the worktree branch based on PR #301.

## 9. Decisions (final answers in `decisions.md`)

Outcome: 1 = A (`createReactAgent`), 2 = A (keep `langfuse-langchain`), 3 = A (no config key changes; config.d.ts, password and SQLite fixes in a later PR), 4 = A (Strands separate), 5 = clearing checkpoints only if the spike proves migration infeasible, and then ask the user first. The options and reasoning follow.

1. **Agent API.** A: stay on `createReactAgent` (deprecated in langgraph 1.x, still exported, drop-in options after the renames above). B: move to `createAgent` from `langchain@^1.6.10` (adds a dependency, trimming moves to middleware, node names in stream events change, `responseFormat` goes through the new pipeline).
   Recommendation: **A**, with agent creation isolated in one method so B is a small follow-up. It keeps the PR about the version bump and keeps event behaviour verifiable.
2. **Langfuse.** A: keep `langfuse-langchain@^3.39.2` (compatible with core 1.x by inspection, active, no config change). B: switch to `@langfuse/langchain@^6.2.0` (OTel based, Node >=22, config model changes, can clash with adopter OTel). C: drop tracing.
   Recommendation: **A** now, and plan B as a separate change if Langfuse deprecates v3. Do not drop it, adopters use it.
3. **Adopter-facing config.** A: no config key changes, only the package-level breaking change (core 1.x for custom tools, Node 22+ for OpenAI) with a minor bump on 0.x packages and migration notes. B: also allow config changes now (fix `config.d.ts` nesting and the `baseUrl: number` typo, encode Postgres password, SQLite file path).
   Recommendation: **A** for the upgrade. Put the `config.d.ts` fix, password encoding and SQLite path in a separate small PR, since they change behaviour independent of LangChain.
4. **Strands agent module.** A: keep it as the separate spike proposed earlier. B: evaluate it inside this upgrade.
   Recommendation: **A**. The upgrade should end with a green, reviewable PR, and a new agent type needs its own requirements, config schema and extension-point review.

Additional question for the user (affects the risk plan): if resuming 0.x checkpoints fails in the spike, is "clear stored conversation checkpoints, note it in the changeset" acceptable, or must old threads keep working? Recommendation: acceptable only if the spike proves migration is not feasible; ask again then.

## 10. Backlog (seen, not in scope)

- `on_tool_start` `input.input` is undefined for structured tools.
- `strTokenCounter` throws on non-text blocks.
- `config.d.ts` nesting mismatch and `baseUrl: number`.
- Postgres password not URL-encoded; SQLite checkpointer always `:memory:`.
- Langfuse handler construction not guarded.
- Workspace `engines` lists `22 || 24` but CI targets 24 and 26.
