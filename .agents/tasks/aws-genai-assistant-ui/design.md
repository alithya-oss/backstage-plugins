# AWS GenAI Assistant: assistant-ui feature set, design

Status: APPROVED. Decisions are recorded in `decisions.md`. Nothing here is implemented.
Base: written against `origin/main` 707a9a63; since then #322 (model selector in the composer) merged, `origin/main` is dc06d4b7. Workspace `workspaces/aws`. Packages: `plugins/aws-genai` (frontend), `plugins/aws-genai-backend`, `plugins/aws-genai-common`, `plugins/aws-genai-node`, `plugins/aws-genai-agent-langgraph`.
Library: `@assistant-ui/react` declared `^0.15.16` in `plugins/aws-genai/package.json`, 0.15.38 installed in `workspaces/aws/node_modules`. The page drives it through `useExternalStoreRuntime` with an `ExternalStoreAdapter<AssistantTurn>` built in `useAssistantThread.ts` (`messages`, `convertMessage`, `isRunning`, `isLoading`, `onNew`, `setMessages`, `onCancel`). The thread uses `ThreadPrimitive`, `MessagePrimitive.Parts` with `Text: MarkdownText` and `tools.Fallback: ToolCallCard`, and `ComposerPrimitive` (`Thread.tsx`, `Composer.tsx`).

## 0. Findings that change the brief

1. **RESOLVED (D0): the model selector is merged as #322 (dc06d4b7).** At the time of writing it was not on `origin/main`. `git log origin/main` shows #319 is "chore: add npm first-publish and trust-github Node scripts". `feat/aws-genai-composer-model-selector` has no commits beyond 707a9a63 and no remote branch. The work sits uncommitted in `.worktrees/aws-genai-composer-model-selector` (16 modified files under `Composer*`, `HistorySidebar*`, `ModelSelector`, `ModelStatusCard`, `ChatModal*`, `useAssistantChat`, docs, plus an untracked `ModelStatusChip.tsx`, a changeset and an openspec change). `Composer.tsx` on main still has no model selector. This design is written against main. The Composer, left column and modal header files it touches are the same ones the phases below touch, so that work must be committed and merged first (decision D0).
2. **The producer never emits `ToolResultEvent`, and never sets `id` on `ToolEvent`.** The schema (`aws-genai-common/src/events.ts`), the consumer (`useAssistantThread.ts`, `ToolCallCard.tsx`) and the recorder (`recordTurns.ts`) all handle them, but `ResponseTransformStream` (`aws-genai-agent-langgraph/src/util/transform.ts`) only maps `on_chat_model_stream`, `on_chat_model_end` and `on_tool_start`. No `on_tool_end` handler exists anywhere in `plugins/`. Today every tool card stays on "Running" and stored `toolInvocations` have no output. Item 3 (Tools) is therefore half working, not done.
3. **RESOLVED: Copy/Download per answer and highlight.js colouring are being restored by a separate PR (`fix/aws-genai-restore-copy-download-highlighting`).** P1 builds on it and does not reimplement Copy/Download. At the time of writing there was no `MessageActions` component on main, nor in the worktree. `ToolCallCard` has a copy button for tool results only. Assistant messages have no action bar.
4. **Item 9 duplicates item 4.** Not guessed; see D1.

## 1. Cross-cutting design

### 1.1 Technology stack (locked on approval)

Frontend: React with `@assistant-ui/react` (external store runtime, kept), `@backstage/ui` and CSS modules as today, `@backstage/frontend-plugin-api` extension blueprints for the generative-UI extension point. Backend: Express router, Knex, LangGraph 1.7 `createReactAgent`, `@langchain/core` 1.5 content blocks, existing checkpointers. No new runtime dependency is planned. The assistant-ui floor in `package.json` is raised to the lowest version that has `onRespondToToolApproval` and `ToolCallMessagePart.approval` (confirm in P2 by diffing release notes; 0.15.38 has both).

### 1.2 Event protocol evolution

`EventSchema` is a strict discriminated union and a client throws on an unknown `type`. Every new event is therefore opt-in. `ChatRequest` gains `features?: ('toolResults'|'reasoning'|'sources'|'approvals'|'suggestions'|'done')[]`; `toolResults: true` stays and is read as including `toolResults`. The router drops events the request did not opt into, and ignores unknown feature names (forward compatibility, no 400). The legacy client (`lib/chatManager.ts`) and `chatSync` callers send no features and see the old shapes.

New events (all additive):

| Event                  | Fields                                                                 | Purpose                                                         |
| ---------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------- |
| `ReasoningEvent`       | `token`, `id?`                                                         | Reasoning text fragment (item 2)                                |
| `SourceEvent`          | `id`, `kind`, `title`, `url?`, `entityRef?`, `snippet?`, `toolCallId?` | A cited source (item 5)                                         |
| `ApprovalRequestEvent` | `approvalId`, `toolCallId`, `name`, `input`, `message?`, `expiresAt`   | Run paused for a decision (item 4)                              |
| `DoneEvent`            | `finishReason: 'stop'\|'approval'\|'cancelled'`, `messageId`           | Explicit end of a run (replaces "stream closed means complete") |
| `SuggestionsEvent`     | `suggestions: string[]`                                                | Model follow-ups, only if D8 picks them                         |
| `ToolEvent` (extended) | `id` always set, early emission                                        | See 2.3                                                         |

### 1.3 Assistant turn as ordered parts

Today `AssistantTurn` is `{text, invocations}` and `convertMessage.ts` always renders all tool calls first, then one text part. The turn becomes an ordered list `parts: (reasoning | text | tool-call | source)[]`, which maps one to one onto assistant-ui message content. Persistence adds a nullable text column `parts` (JSON) on `chat_session_messages` (additive Knex migration `2026xxxx_message_parts.js`). `content` stays the plain-text answer (titles, list filtering, legacy readers), and `tool_invocations` stays written for older readers. Rows without `parts` are converted on read by the existing `toAssistantTurns` rule (invocations, then text). This is the prerequisite of items 2, 3, 5, 6 and so goes in the first PR.

### 1.4 Security and permissions (apply to every phase)

- Events are built from an allowlist of fields in the transform. Nothing from `configurable` (which holds `credentials`), model config, `profile`, or `apiKey` is ever placed in an event. `describeModel` stays the only place model config is projected, and it stays sanitized.
- Tools keep running with the calling user's credentials through `actions.invoke({id, input, credentials})`. The Backstage actions registry enforces permissions. Approval never substitutes for a permission check: the resuming request supplies its own credentials, so a user who cannot run an action gets the registry's denial even after "approve".
- Source URLs: only `http(s):` and relative Backstage paths are linked; `rel="noopener noreferrer"`; anything else renders as plain text.
- Generative UI is code registered by frontend plugins and selected by tool name. The server and the model never send markup or component specs.

## 2. Items 1 and 3: Streaming and Tools (exist; close the gaps)

**Exists today.**

- SSE endpoint `POST /v1/chat` (`router.ts` lines 58-120) writes `stringifyEvent` per event with an explicit flush; `AgentApiClient.chatStream` parses the SSE into `ChatEvent`.
- Token chunks via `on_chat_model_stream` (`transform.ts`), applied by `patchTurn` per token in `useAssistantThread.ts`; Markdown re-renders per token.
- Tool list per agent: `GET /v1/agents/:agent/tools`, per-chat switches in the "+" popover (`ComposerToolsPopover`, `ToolGroups`), `enabledActions` and `enabledSearchIndexes` sent per run; tools discovered from the registry with include/exclude/attributes filters and destructive actions withheld (`tools/actionFilter.ts`).
- Tool card with name, status, collapsible arguments and result, copy (`ToolCallCard.tsx`).
- Abort: `request.on('close')` aborts the run (`router.ts`), `onCancel` aborts the fetch.

**Gaps to close (P1):**

1. `ToolResultEvent` and `ToolEvent.id` are never produced (finding 2). Fix in the transform: emit `ToolEvent` per entry of `AIMessage.tool_calls` at `on_chat_model_end` (id = model tool-call id, `input = JSON.stringify(args)`), and `ToolResultEvent` at `on_tool_end` (id = `ToolMessage.tool_call_id`, `output` = string content, `isError = status === 'error'`). This also removes the known `on_tool_start` bug (`msg.input.input` is undefined for structured tools, because the input is an object). Spike in P1 to confirm `on_tool_end.data.output` is a `ToolMessage` carrying `tool_call_id` for `DynamicStructuredTool` under `createReactAgent` v2. Fallback if not: wrap the tool `func` in `buildActionsTools` and emit through `config.writer`/a custom event.
2. A tool that throws makes the whole run fail with an `ErrorEvent`. ToolNode's `handleToolErrors` default turns the exception into an error `ToolMessage`; confirm and surface it as `ToolResultEvent{isError:true}` so the model can recover and the card shows "Failed".
3. Ordering: parts instead of "tools first, then text" (1.3).
4. A stray `'\n\n'` `ChunkEvent` is emitted after every model call (`on_chat_model_end`), so stored `content` carries blank trailers and a model call that produced no text still adds them. Replace with an explicit paragraph break only between two non-empty text segments (done client side when starting a new text part).
5. Cancel mismatch: `onCancel` removes the running turn (`commit(... filter(status !== 'running'))`) although the backend persists the partial reply as `interrupted` (`recordTurns.settle(true)`). After a reload the user sees text that vanished on screen. `AssistantTurnStatus` already has an unused `cancelled` variant. Target: keep the partial turn, mark it `cancelled`, render "Stopped". The post-cancel `setMessages` resync in `useAssistantThread.ts` is adjusted accordingly.
6. No terminal event: a connection the proxy cut mid-run looks like completion. Add `DoneEvent`; a stream that ends without it (when requested) is treated as interrupted.
7. No keep-alive: reasoning models can be silent for a long time and ingress idle timeouts close the stream. The router writes an SSE comment line (`: ping`) every 15 s, which `AgentApiClient` already ignores if it follows the SSE spec (verify in `AgentApiClient.test.ts`, add a case).
8. Rendering cost: one React state commit and a full-list `map` per token. Batch tokens per animation frame in `useAssistantThread.ts` (buffer, flush with `requestAnimationFrame`, flush immediately on any non-chunk event and on end).
9. Tool results can be large and are stored and sent whole. Cap each stored/streamed `output` at a configurable size (default 64 KiB, `genai.chat.maxToolOutputBytes`), append a visible "truncated" marker, and keep the full text only in the LangGraph state.
10. Token-level streaming of tool arguments (`tool_call_chunks`) is not implemented. Recommendation: do not build it in P1. Arguments complete within a model step, and a card that appears with complete arguments plus a "Running" state is adequate. Revisit only if long arguments are common (decision D9).
11. Tool presentation: the card shows the raw action name (for example `catalog:query-catalog-entities`). Show the registry display name (`AgentToolDescriptor` from `GET /tools` is already loaded by `useAgentCatalogs`) and a state label set of: Running, Awaiting approval (P2), Denied (P2), Failed, Done.
12. The server does not enforce "one run at a time per session"; only the client does (`runRef`). Add a per-session in-flight guard in `DefaultAgentService.stream` returning `ConflictError` (409). Needed before approval/resume and branching, which add more ways to start a run.

**Action bar (small, part of P1).** Build on the restored Copy/Download action bar from the separate PR (rebase P1 onto it, or branch from `origin/main` after it merges); do not reimplement it. Edit and Reload slots are filled in the branching phase. Download is not part of this design (D1 may add it).

## 3. Item 2: Reasoning

**Exists.** Nothing. `transform.ts` emits `msg.text` only and skips chunks with `tool_call_chunks`, so reasoning blocks are dropped (or flattened) and never shown. `strTokenCounter` in `modifier.ts` throws `Unsupported message content` for any non-text block, so `messagesMaxTokens` combined with a reasoning model fails on the second turn.

**Target (assistant-ui `reasoning` message part, `MessagePrimitive.Parts components.Reasoning`/`ReasoningGroup`).** A collapsible "Thinking" block above the answer, expanded while it streams and collapsed when the answer text starts (D3 picks the default). Empty reasoning renders nothing.

**Backend.**

- `transform.ts` reads `msg.contentBlocks` (LangChain 1.x standard blocks) instead of `msg.text`: `reasoning` blocks become `ReasoningEvent`, `text` blocks become `ChunkEvent`. Provider-specific shapes (`additional_kwargs.reasoning_content` for OpenAI-compatible servers and Ollama) are normalised in one helper, `extractBlocks(chunk)`, so the rest does not branch by provider.
- Opt-in model config in `aws-genai-agent-langgraph/src/config` (and `config.d.ts`): `reasoning: { enabled: boolean, budgetTokens?, effort? }` per agent. Mapping: Bedrock Converse `additionalModelRequestFields.thinking` for Claude models (this forces `temperature: 1` and requires `maxTokens > budgetTokens`, validated at config read with a clear error); OpenAI via the Responses API (`useResponsesApi`, `reasoning.summary: 'auto'`), since Chat Completions does not return reasoning; Ollama `think: true`. Nova and other Bedrock models: confirmed in the P1 spike per model family, unsupported combinations are rejected at startup, not at the first request.
- `strTokenCounter` counts text and reasoning text blocks and ignores signatures and tool blocks, so it no longer throws. Constraint: when thinking is enabled Bedrock needs the signed reasoning block of an assistant tool-use turn echoed back unchanged; `trimMessages` must therefore never cut inside a tool-use pair. The existing `startOn: 'human'` keeps pairs together; a test covers it.
- Persistence: `parts` of the assistant row hold reasoning text, capped at `genai.chat.maxReasoningChars` (default 16000) per turn. Signatures never reach the client or `chat_session_messages`; they stay in the LangGraph checkpoint (D3).

**Recommendation.** Enable per agent through config (off by default, so nothing changes for existing adopters), collapsed once the answer begins, stored with the cap.

## 4. Item 4 (and 9?): Approval (human in the loop)

**Exists.** No approval. The only guard is static: destructive registry actions are hidden unless an include pattern names them (`actionFilter.ts`). `onRespondToToolApproval` and `ToolCallMessagePart.approval` exist in assistant-ui 0.15.38 but are unused.

**Which calls need approval (D2).** Recommendation: a new per-agent `tools.approval` block: `{ required: string[] (globs on action id), destructive: 'require' | 'skip' }`, default `destructive: 'require'`. Result: an adopter that opts a destructive action in through `tools.include` is asked for approval before each run of it; read-only actions never prompt; any other action can be added by glob (for example `scaffolder:*`). Peer-agent tools are never gated. Reason for not "all non-read-only": the registry's `readOnly` flag is optional and many actions leave it unset, which would prompt constantly.

**Mechanism (LangGraph interrupt/resume).**

1. `LangGraphReactAgentType.buildActionsTools` wraps the `func` of each gated tool. The first statement, before any side effect, is `interrupt({kind:'approval', toolCallId, action: action.id, name, input})`. `createReactAgent` is created with `version: 'v2'` so each tool call is its own task and tool calls that already finished are not re-run on resume. The checkpointer is already passed (`checkpointer: this.checkpointSaver`).
2. The run ends: the transform sees the interrupt (`__interrupt__` in the stream output, or `getState().tasks[].interrupts` after the stream) and emits `ApprovalRequestEvent` (one per pending call, `approvalId` = the interrupt id) then `DoneEvent{finishReason:'approval'}`. `expiresAt = now + approval.timeoutMinutes` (default 30).
3. The UI shows the tool part as "Awaiting approval" with Approve and Deny. It maps to `part.approval = {id: approvalId}` and `onRespondToToolApproval({approvalId, approved, reason})` in the adapter.
4. When every pending approval of the turn is decided, the client posts `POST /v1/chat` with `{agentName, sessionId, resume: {approvals: [{approvalId, decision: 'approve'|'reject', reason?}]}, enabledActions, enabledSearchIndexes, features}` and no `userMessage`. The agent calls `streamEvents(new Command({resume: {[approvalId]: decision}}), {thread_id})`. Approve: the wrapped `func` continues and runs the action. Reject: `func` returns a `ToolMessage`-style text "The user denied this action" (`isError: false`, state shown as Denied), and the model answers accordingly. The resumed stream continues the same assistant turn (same `messageId`).
5. `AgentType.stream` gets optional `resume` and `approval` options; both optional, so third-party agent types and `generate()` are unaffected. `generate()` and service principals never prompt: a gated tool without an interactive user is refused with an error result ("approval required but no user is available").

**Rules the server enforces on resume.**

- The session must belong to the caller (`getSession(agent, principal, sessionId)`, same as today), not be ended, and have a pending interrupt (read from the checkpoint via `agent.getState`). An `approvalId` not in that set is rejected, so a client cannot invent an approval. The approved arguments come from the checkpoint, never from the request; there is no "edit arguments" in this design.
- Expired approval (`now > expiresAt`, stored with the paused turn): treated as reject with reason "expired", the run continues, the UI shows "Expired".
- The tool set is rebuilt for the resume run with the resuming user's credentials. If the gated action is no longer available (filtered, toggled off in `enabledActions`), the resume is refused with 409 and the call is rejected.
- A new user message sent while approvals are pending first rejects them with reason "superseded" (a `Command` resume), then runs the message. This is required, not optional: an `AIMessage` with a `tool_use` and no result makes Bedrock reject the next request.
- Cancel/stop while paused is not a stream cancel (the stream already ended). The Stop control in that state sends a reject-all resume.
- Double submit: the per-session in-flight guard (2.12) answers 409.

**Persistence.** The turn is persisted at pause (`recordTurns` settles on `DoneEvent{approval}`), with the invocation marked `approval: {id, state: 'pending', requestedAt}` inside `parts`. The resumed run does not append a new row; it updates that row through a new `SessionsStore.updateTurn(agent, sessionId, principal, sequence, patch)` and a `recordTurns` option `continueFrom`. On reload a pending approval is still shown if the checkpoint still has it. If the checkpoint is gone (in-memory or `:memory:` SQLite after a restart, see `createCheckpointer`), the backend reports the approval as `lost` and the UI shows "Can no longer be approved".

**Audit and logging.** `logger.info` at request, decision and execution with: user entity ref, agent, session id, action id, approval id, decision, reason. Tool arguments are logged only at `debug`. If `coreServices.auditor` is available in the backend plugin, emit `aws-genai.tool-approval` events with the same fields (confirm availability in P2); otherwise the logger is the audit trail. Frontend logs nothing.

**Error handling (resume).**

| Condition                                                                                       | Recoverable | Caller gets                                                   | Log              |
| ----------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------- | ---------------- |
| Body has both `userMessage` and `resume`, or neither                                            | yes         | 400                                                           | none             |
| `resume.approvals` empty, more than 20 entries, `decision` not in enum, `reason` over 500 chars | yes         | 400                                                           | none             |
| Session unknown, foreign or ended                                                               | no          | 404 / 409 as in `stream`                                      | warn for foreign |
| No pending interrupt, or unknown `approvalId`                                                   | no          | 409 "no pending approval"                                     | warn             |
| Approval expired                                                                                | yes         | run continues as rejected, `ApprovalRequestEvent` not re-sent | info             |
| Registry denies the action for the user                                                         | yes         | `ToolResultEvent{isError:true}` with the denial text          | warn             |
| Checkpoint missing                                                                              | no          | 409 "approval can no longer be given"                         | warn             |
| Run already in flight                                                                           | yes         | 409                                                           | none             |

## 5. Item 5: Sources

**Exists.** Nothing structured. Backend search tools return `location`, `title`, `text` (`actions/techDocsSearch.ts`) and the catalog tools return entities, but the UI only prints raw tool JSON in the card.

**Target (assistant-ui `source` message part, `MessagePrimitive.Parts components.Source`).** A "Sources" list under the answer with title, type icon and link, deduplicated by URL or entity ref, numbered `[1]..[n]`. Inline `[n]` citations in the text are a second step (D4).

**Backend.** A `SourceExtractor` registry in `aws-genai-backend/src/service/sources/` maps `(action id glob) -> (parsed tool output) -> Source[]`. Built-ins: `aws-genai:techdocs-search` and `techdocs-read` (location to a TechDocs path), `aws-genai:catalog-search` and the catalog registry actions (`entityRef`, title), any other tool whose output contains URLs is NOT mined (no regex over free text). Adopters add extractors through a new `genaiSourceExtractorsExtensionPoint` in `aws-genai-node` (additive). The extraction runs as a transform between `agent.stream` and `recordTurns` in `DefaultAgentService.stream`, so the LangGraph module stays provider- and plugin-agnostic and sources are persisted in `parts`. Extractor exceptions are caught, logged at `warn`, and produce no sources; a run never fails because of sources.

**Frontend.** `SourceEvent` becomes a `source` part. Relative TechDocs locations and entity refs are resolved with the app's route refs (`techdocsRouteRef`-style external route and `entityRouteRef`; if the plugin is not installed the entry renders unlinked). External URLs follow 1.4.

## 6. Item 6: Generative UI

**Exists.** One generic `ToolCallCard` (`tools.Fallback`). `ToolGroups` groups tools only in the picker.

**Target (assistant-ui tool UIs: `MessagePrimitive.Parts components.tools.by_name`).** A registry of tool-specific components that render a tool call's arguments and result, falling back to `ToolCallCard`. Built-ins: catalog entity list and entity card for `catalog:get-catalog-entity` and `catalog:query-catalog-entities` results (using `EntityRefLink` and `EntityDisplayName` from `@backstage/plugin-catalog-react`, already a dependency), TechDocs result list for `aws-genai:techdocs-search`. Scaffolder task progress needs `@backstage/plugin-scaffolder-react` as a new dependency and a task-id output contract; recommended to defer (D5).

**Extension mechanism.** A new NFS blueprint `AssistantToolUiBlueprint` exported from `@alithya-oss/backstage-plugins-aws-genai`, params `{ tools: string[] (action id globs), component: lazy () => Promise<ToolUiComponent> }`. The Assistant page and the chat modal declare an input that collects them and build the `by_name` map plus the `Fallback`. Another plugin contributes a tool UI by adding the extension; no change in aws-genai. The legacy (non-NFS) system gets the built-ins only (D5).

**Component contract.** Receives the assistant-ui `ToolCallMessagePartProps` (`toolName`, `args`, `argsText`, `result`, `isError`, `status`, `approval`). It receives nothing the user cannot already see in the card. A throwing component is caught by an error boundary and the generic card renders instead. Result parsing is defensive (`zod` safeParse); unparsable output falls back to the card.

## 7. Item 7: Suggestions

**Exists.** Starter prompts per surface in the modal only (`ChatModal/starterPrompts.ts`, `StarterPrompts.tsx`). The Assistant page empty state is the text "How can I help?".

**Target (assistant-ui `suggestions` on the adapter, `ThreadPrimitive.Suggestions`, `SuggestionPrimitive`).**

- Static: `genai.agents.<name>.suggestions: string[]` (≤ 6, each ≤ 200 chars, validated at config read) shown in the empty state of the page and as fallback in the modal; the modal's contextual starters (`starterPrompts.ts`) keep priority on their surface. Zero LLM cost.
- Follow-ups after each answer: an extra, cheap model call (config `genai.agents.<name>.followUps: { enabled, model? }`), run after `DoneEvent` for `stop`, with a 5 s timeout and a 3-suggestion cap, delivered as `SuggestionsEvent` on the same stream before it closes, never blocking the answer. Failure is swallowed (debug log). Cost is one short extra call per answer.

**Recommendation.** Static first, follow-ups behind an opt-in flag in the same phase (D8).

## 8. Item 8: Branching

**Exists.** None, deliberately: a comment in `useAssistantThread.ts` states there is no `onEdit` and no `onReload` because conversation memory is server-side, so editing would leave the agent remembering turns the page discarded. History in `chat_session_messages` is a flat list keyed `(session_id, sequence)`; the LangGraph checkpoint is a second, separate record of the same conversation.

**Target (assistant-ui `BranchPickerPrimitive`, `ActionBarPrimitive.Edit` and `.Reload`, `onEdit`, `onReload`, `ExportedMessageRepository` with `parentId`).** Editing a user message or regenerating an answer creates a sibling; a "‹ 2/3 ›" picker switches between siblings; the visible path is the active branch.

**Option A (recommended): fork the LangGraph checkpoint.** Before each run, record the checkpoint id that precedes the new user message (`getState` config `checkpoint_id`) on the user row. Edit and regenerate send `parentMessageId`; the backend resumes from that checkpoint (`configurable: {thread_id, checkpoint_id}`), which LangGraph treats as a fork within the same thread. The model sees exactly the right history including tool messages and reasoning signatures.
**Option B: replay.** Start a new thread, re-inject stored turns up to the parent. Works on any checkpointer, but the stored history lacks tool messages and signatures, so tool-using conversations are replayed lossy.
Choice: A. Constraint: forks need a persistent checkpointer; with `MemorySaver` or the `better-sqlite3` `:memory:` saver after a restart, edit and regenerate on older messages return 409 and the UI hides Edit/Reload for messages whose `checkpointId` cannot be resumed (`canBranch: false`). A is also what makes approval resume work, so it adds no new infrastructure.

**Persistence.** Additive migration on `chat_session_messages`: `message_id` (string, unique per session, backfilled `"<session_id>:<sequence>"`), `parent_id` (nullable string, backfilled to the previous row's id, giving the existing linear chain), `checkpoint_id` (nullable string); `chat_sessions.head_message_id` (nullable). `(session_id, sequence)` stays the primary key and the insertion order. `appendTurns` takes `parentId` and moves the head; `deleteSession` cascade is unchanged.
API: `GET /v1/conversations/:agent/:sessionId/turns` keeps returning the active branch, linear, as today; `?branches=all` returns every node with `id`, `parentId`, `checkpointId?`. `ConversationTurn` gets optional `id`, `parentId`. `ChatRequest` gets `parentMessageId?` (must belong to the session; else 400) and `regenerate?: boolean`.
Frontend: `useAssistantThread` switches from `messages` to `messageRepository` (`{headId, messages: [{message, parentId}]}`), implements `onEdit`, `onReload` and `unstable_onBranchChange` to persist the head through a new `PUT .../head` call (so a reload shows the branch the user left on).
**Effects.** Titles: derived once from the first prompt and never rewritten (`whereNull('title')`), so editing the first message does not retitle; a user rename wins as today. Conversation list and filters use title and `last_activity` only, so they are unaffected. Exports: none exist; a future export serializes the active branch. Deleting a conversation removes all branches. Concurrency: two tabs on one session race on the head; `appendTurns` checks that the given parent exists and runs in the existing transaction, and the per-session in-flight guard (2.12) serializes runs.
Interaction with approval: editing or regenerating while approvals are pending first rejects them as "superseded" (section 4).

## 9. Files touched per phase (index)

- Common: `aws-genai-common/src/events.ts`, `types.ts` (events, `features`, `resume`, `parentMessageId`, parts types).
- Node: `aws-genai-node/src/types.ts` (optional `resume`, `approval`, `checkpointId` options), `extensions.ts` (source extractor extension point).
- LangGraph: `util/transform.ts`, `util/modifier.ts`, `LangGraphReactAgentType.ts`, `config/*` (+ `config.d.ts`).
- Backend: `service/router.ts`, `service/DefaultAgentService.ts`, `service/recordTurns.ts`, new `service/sources/`, `database/SessionsStore.ts`, new migrations, `config/config.ts`, `plugin.ts`.
- Frontend: `AssistantPage/{useAssistantThread.ts, convertMessage.ts, assistantThreadTypes.ts, Thread.tsx, ToolCallCard.tsx, MarkdownText.tsx, Composer.tsx}`, new `ReasoningPart`, `SourcesList`, `ToolApproval`, `BranchPicker`, `MessageActionBar`, `ToolUi` registry; `api/AgentApi*.ts`; `extensions/{assistant-page,chat-modal}.tsx`; `ChatModal/*` (shares Thread/Composer, so it inherits every phase).
- Docs and release: `workspaces/aws/docs/genai/{assistant-page,chat-modal,actions-and-tools,langgraph-agent}.md`, package READMEs, one changeset per phase per touched package (minor), `yarn build:api-reports` for common/node/frontend.

## 10. Testability

Unit: transform mapping with synthetic `StreamEvent` sequences (text, reasoning blocks, tool calls, tool end, interrupt); `extractBlocks` per provider shape; `strTokenCounter` with reasoning blocks; `convertMessage` parts ordering; `recordTurns` with new events, pause and `continueFrom`; `SessionsStore` tree and head methods against sqlite; source extractors; `selectActions`/approval policy; router validation table; reducer-style tests for `useAssistantThread` (rAF batching, cancel keeps partial, approval state). Integration: LangGraph agent with a fake chat model and `MemorySaver`: tool call, interrupt, resume approve, resume reject, supersede, fork from checkpoint; router + `DefaultAgentService` with the Backstage test database for resume ownership and 409 cases; React tests (`screen`, `findBy*`) for the approval card, branch picker, sources list, reasoning block, tool UI fallback on a throwing component. Not testable automatically: real Bedrock/OpenAI reasoning output; covered by a documented manual check and one recorded sample payload per provider used as a fixture.

## 11. Phasing (proposal, D10)

- **P0** Model-selector work: done (#322). P1 must also sit on the restored Copy/Download PR.
- **P1 Streaming, tools, reasoning.** Items 1, 2, 3. Common/events and `features`, `DoneEvent`, tool id/result fix, `parts` migration and ordered rendering, cancel-keeps-partial, rAF batching, keep-alive, in-flight guard, output cap, tool names, reasoning end to end. Largest PR because the protocol and the persisted shape change here. Can be split P1a (streaming/tools) and P1b (reasoning) if the diff is too large.
- **P2 Approval.** Item 4. Depends on P1 (ids, parts, `DoneEvent`, in-flight guard).
- **P3 Sources and generative UI.** Items 5, 6. Depends on P1 (parts, tool ids). Independent of P2.
- **P4 Suggestions.** Item 7. Small; can ship any time after P1.
- **P5 Branching.** Item 8. Depends on P1 (parts), P2 (checkpoint handling, supersede rule). Highest risk (migration, checkpoint forks), so it stands alone. If the user prefers four PRs, suggestions fold into P3 and branching is P4.

## 12. Decisions (answered; see decisions.md)

- **D0** Model-selector work: commit and merge it before P1, or fold it into P1?
- **D1** What was item 9 ("Approval" again)? Duplicate, or Attachments / Feedback (thumbs) / Edit-regenerate (already in branching) / Download-export / other?
- **D2** Approval policy: destructive actions only, per-agent globs (recommended: both through `tools.approval`), or something else? Timeout default 30 min, expired counts as reject?
- **D3** Reasoning: providers in scope (Bedrock Claude, Nova, OpenAI via Responses API, Ollama), default collapsed, stored in history with a cap?
- **D4** Sources: scope (TechDocs and catalog results via extractors, recommended), rendering (list first, inline `[n]` later)?
- **D5** Generative UI: built-ins (catalog entity cards, TechDocs results), scaffolder progress now or later, extension blueprint for other plugins, legacy system support?
- **D6** Approval audit: logger only, or also the Backstage auditor service if present?
- **D7** Branching: Option A (checkpoint fork, needs persistent checkpointer) accepted? Edit on user messages and regenerate on answers both?
- **D8** Suggestions: static only, or also model follow-ups (extra LLM call per answer)?
- **D9** Streaming gaps: accept the list in section 2, and skip token-level tool argument streaming?
- **D10** Phasing and order.
