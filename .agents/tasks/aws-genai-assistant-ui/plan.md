# Implementation Plan: assistant-ui features for the AWS GenAI Assistant

Workspace `workspaces/aws`. Design `design.md`, decisions `decisions.md`, OpenSpec change `openspec/changes/add-aws-genai-assistant-ui-features` (validated `--strict`, not archived). Item 9 of the request repeats Approval: treated as a duplicate of item 4 (D1), nothing added.

Common rules for every phase

- Worktree `.worktrees/aws-genai-p<N>-<name>`, one branch per phase. P1 branches from `origin/main`. P2-P5 depend on the previous phases and nothing is merged during this run, so each branches from the previous phase branch and its PR targets that branch (retarget to main once the parent merges). This is the one deviation from "from origin/main"; the alternative cannot compile.
- First step in a worktree: `cd <worktree>/workspaces/aws && yarn install --immutable` (so husky works). Node: `export PATH="$HOME/.nvm/versions/node/v24.21.0/bin:$PATH"`.
- Checks from the worktree's `workspaces/aws`: `yarn tsc:full`, `yarn lint`, `CI=true yarn test <paths> --watchAll=false`, `yarn prettier:check` (ignore only gitignored `app-config.local.yaml`), `yarn build:api-reports:only --ci` after a fresh tsc (run `yarn build:api-reports` to regenerate, commit `report.api.md`).
- Copyright header with the current year on new `.ts/.tsx` files. No ESLint/Prettier/TS config edits. Never touch `app-config.local.yaml`. Do not touch the running `yarn dev` (3000/7007) or run `yarn build`.
- Commits: `git commit -s` with trailer `Co-authored-by: Kiro (Amazon) <kiro@amazon.com>`, never `--no-verify`. Never push to or merge into main; push the phase branch, open the PR from `.github/PULL_REQUEST_TEMPLATE.md` (tick only what was done), watch CI to completion and fix failures. At the end remove the worktree, keep the branch.
- Every changed published package gets `.changeset/<name>.md` in `workspaces/aws` (minor), short, written for adopters, no function names.
- Tests: fewer thorough tests; React Testing Library with `screen` and `findBy*`.
- Tick the matching `tasks.md` boxes in the OpenSpec change as part of each PR.

Precondition for P1 (D0): the Copy/Download + highlight.js restore must be on `origin/main` (or P1 branches from that PR's branch). If neither exists, the P1 setup step stops with a warning; do not reimplement it.

## P1 Streaming, tools, reasoning (items 1, 2, 3) - branch `feat/aws-genai-assistant-streaming-reasoning`

1. Common: `aws-genai-common/src/events.ts` add `ReasoningEvent`, `DoneEvent`, `ToolEvent.id`; `types.ts` add `ChatRequest.features`, parts types, `ConversationTurn.parts`. Verify: common tests, tsc.
2. LangGraph (`aws-genai-agent-langgraph/src/util/transform.ts`, `modifier.ts`, config + `config.d.ts`): spike first (`on_tool_end` output is a `ToolMessage` with `tool_call_id`; Nova reasoning support), emit `ToolEvent` at `on_chat_model_end` from `tool_calls`, `ToolResultEvent` at `on_tool_end` (errors as `isError`), reasoning from `contentBlocks` via `extractBlocks`, drop the `'\n\n'` chunk, `strTokenCounter` tolerant of reasoning/tool blocks, per-agent `reasoning: {enabled, budgetTokens?, effort?}` mapping for Bedrock Claude / OpenAI Responses / Ollama, validated at startup. Tests: transform with synthetic events, extractBlocks per provider, token counter, trim keeps tool-use pairs.
3. Node/backend: router drops events not in `features`, `: ping` every 15 s, `DoneEvent`; `DefaultAgentService.stream` in-flight guard (`ConflictError`); `recordTurns` stores `parts` (reasoning capped by `genai.chat.maxReasoningChars`, outputs capped by `genai.chat.maxToolOutputBytes`); migration `2026xxxx_message_parts.js`; `SessionsStore` read/write `parts` with fallback conversion. Tests: router, service, recordTurns, store on sqlite.
4. Frontend (`AssistantPage/useAssistantThread.ts`, `convertMessage.ts`, `assistantThreadTypes.ts`, `Thread.tsx`, `ToolCallCard.tsx`, new `ReasoningPart`): ordered parts, rAF token batching, cancel keeps partial as `cancelled` ("Stopped"), unterminated stream = interrupted, tool display names and states (Running, Failed, Done), reasoning collapsible (collapsed once text starts), request sends `features`. Legacy `chatManager` untouched. Tests: reducer/hook tests, `convertMessage`, reasoning and tool card with `screen`.
5. Config and docs: `config.d.ts` entries; `app-config.yaml` example:
   ```yaml
   genai:
     chat: { maxToolOutputBytes: 65536, maxReasoningChars: 16000 }
     agents:
       default:
         reasoning: { enabled: true, budgetTokens: 4000 }
   ```
   Update `docs/genai/{assistant-page,chat-modal,langgraph-agent,actions-and-tools}.md` and the five package READMEs where behavior changes. Changesets: common, node (if types change), agent-langgraph, backend, aws-genai. Run api reports, tsc, lint, prettier, targeted tests.

## P2 Approval (item 4) - branch `feat/aws-genai-assistant-tool-approval` (from P1)

1. Common/node: `ApprovalRequestEvent`, `ChatRequest.resume`, optional `resume`/`approval` options on `AgentType.stream` (additive).
2. LangGraph: `tools.approval {required: string[], destructive: 'require'|'skip', timeoutMinutes}` in config + `config.d.ts`; wrap gated tool `func` in `buildActionsTools` with `interrupt` before side effects; `createReactAgent` `version: 'v2'`; emit `ApprovalRequestEvent` + `DoneEvent{approval}`; resume via `Command`; `generate()` refuses gated tools. Tests with fake chat model + `MemorySaver`: interrupt, approve, reject, supersede, expiry.
3. Backend: router body validation table (design section 4), resume rules (ownership, pending interrupt via `getState`, 409 cases, rebuilt tool set with caller credentials), `SessionsStore.updateTurn`, `recordTurns` `continueFrom`, logger audit and `coreServices.auditor` if available. Tests: router + service with the backend test database.
4. Frontend: tool part `approval` state, Approve/Deny card, `onRespondToToolApproval`, resume POST when all decided, Stop while paused = reject-all, "Expired"/"Can no longer be approved" states. Raise the assistant-ui floor only if needed. Tests with `screen`.
5. Docs/config: example
   ```yaml
   genai:
     agents:
       default:
         tools:
           include: ['scaffolder:*']
           approval:
             {
               required: ['scaffolder:*'],
               destructive: require,
               timeoutMinutes: 30,
             }
   ```
   Update `actions-and-tools.md`, `langgraph-agent.md`, `assistant-page.md`, READMEs; changesets; api reports.

## P3 Sources and generative UI (items 5, 6) - branch `feat/aws-genai-assistant-sources-tool-ui` (from P2)

1. Node: `genaiSourceExtractorsExtensionPoint` in `aws-genai-node` (`extensions.ts`); common `SourceEvent` + source part.
2. Backend: `service/sources/` registry with built-in TechDocs and catalog extractors, transform between `agent.stream` and `recordTurns` in `DefaultAgentService`, errors caught and logged at warn, `plugin.ts` wiring. Tests per extractor and failure isolation.
3. Frontend: `SourcesList` (dedupe, numbering, safe links, route-ref resolution), tool UI registry with built-ins (catalog entity list/card, TechDocs results) under an error boundary with zod safeParse, `AssistantToolUiBlueprint` exported from the package and inputs on `extensions/{assistant-page,chat-modal}.tsx`; legacy system built-ins only. Tests: sources list, throwing tool UI falls back, blueprint wiring.
4. Docs: `actions-and-tools.md`, `assistant-page.md`, new section on writing an extractor and a tool UI; READMEs; changesets (common, node, backend, aws-genai); api reports (node, aws-genai, common).

## P4 Suggestions (item 7) - branch `feat/aws-genai-assistant-suggestions` (from P3)

1. Config + `config.d.ts`: `genai.agents.<name>.suggestions` (≤6, ≤200 chars) and `followUps: {enabled, model?}`; example:
   ```yaml
   genai:
     agents:
       default:
         suggestions: ['What can you do?', 'Find docs for my service']
         followUps: { enabled: true }
   ```
2. Backend/common: `SuggestionsEvent`, follow-up call after `DoneEvent{stop}` (5 s timeout, max 3, failure swallowed), agent descriptor exposes static suggestions. Tests including timeout.
3. Frontend: adapter `suggestions`, `ThreadPrimitive.Suggestions` in the page empty state and modal fallback (modal starters keep priority). Tests with `screen`.
4. Docs `assistant-page.md`, `chat-modal.md`, READMEs; changesets; api reports.

## P5 Branching (item 8) - branch `feat/aws-genai-assistant-branching` (from P4)

1. Migration: `message_id`, `parent_id`, `checkpoint_id` on `chat_session_messages` (backfilled linear chain), `chat_sessions.head_message_id`; `SessionsStore` tree, head, `appendTurns(parentId)`. Tests on sqlite incl. backfill.
2. Backend/LangGraph/common: record `checkpoint_id` per user message, `ChatRequest.parentMessageId` and `regenerate`, run from `checkpoint_id`, 409 when not resumable, supersede pending approvals, `GET .../turns?branches=all`, `PUT .../head`, `canBranch`. Tests: fork with `MemorySaver`, router 400/409.
3. Frontend: `useAssistantThread` to `messageRepository`, `onEdit`, `onReload`, `unstable_onBranchChange`, `BranchPicker`, Edit/Reload slots in the action bar hidden when `canBranch` is false. Tests with `screen`.
4. Docs (note persistent checkpointer requirement) in `langgraph-agent.md`, `assistant-page.md`; READMEs; changesets; api reports.

## Digest

Verified: OpenSpec CLI at `~/.local/bin/openspec`, change validated `--strict`; workspace has packages `aws-genai`, `-backend`, `-common`, `-node`, `-agent-langgraph` (each with README, three with `config.d.ts`: aws-genai, backend, agent-langgraph); `workspaces/aws/.changeset/config.json` present; docs in `workspaces/aws/docs/genai/`; `.worktrees/` exists; origin/main is dc06d4b7 and does not yet contain the Copy/Download restore (branch `fix/aws-genai-restore-copy-download-highlighting` has no commits of its own). Test commands not run in this planning step; file paths and line anchors come from `design.md` and were not re-read.
