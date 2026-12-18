# Design and plan: AWS GenAI Assistant panel (tools, Gemini-style history, model status)

Status: FINAL. Approved by the user ("go with recommendations"): D1=A, D2=A (no search), D3=A, D4=A with Bedrock config-only (no token-costing invoke). Options below are kept for the record.

## What already exists (do not duplicate)

Read in the worktree `workspaces/aws`:

- Frontend `plugins/aws-genai/src/components/AssistantPage/`: `AssistantPage.tsx` owns state; `SidePanel.tsx` (presentational) already has a "Conversations" section (New conversation button, flat list, click to resume, no grouping), a "Tools" section (one `Switch` per tool, `disabledTools` set, sent as enabled tool names in the next run) and "Search indexes" switches. Data comes from `useAgentCatalogs.ts` (`useAgentTools`, `useSearchIndexes`, `useConversations`, a generic `useCatalog`). `AgentApi` / `AgentApiClient` already have `getAgentTools`, `getSearchIndexes`, `getConversations`, `getConversationTurns`.
- Backend `plugins/aws-genai-backend`: routes in `src/service/router.ts`: `GET /v1/agents/:agent/tools`, `GET /v1/agents/:agent/search-indexes`, `GET /v1/conversations/:agent`, `GET /v1/conversations/:agent/:sessionId`. `DatabaseSessionStore` (`src/database/SessionsStore.ts`) with `deriveTitle` (first prompt, 80 chars), `appendTurns`, `getTurns`, `getRecentConversations`; migration `migrations/20260901_conversation_history.js` added `chat_sessions.title` and `chat_session_messages`. `Agent.listTools` returns only granted **actions** (`AgentToolDescriptor {name,title,description}` in `aws-genai-common/src/types.ts`); peer agents are not listed.
- Model config is only read inside `aws-genai-agent-langgraph` (`src/LangGraphReactAgentType.ts` creates `ChatBedrockConverse` / `ChatOpenAI` / `ChatOllama` from `LangGraphAgentConfig`: bedrock `{region, modelId}`, openai `{apiKey, modelName?, baseUrl?}`, ollama `{model, baseUrl}`). The `AgentType` interface (`aws-genai-node`) has only `stream` and `generate`, so the backend cannot ask an agent type which model it uses.
- Changesets in `workspaces/aws/.changeset`, docs in `workspaces/aws/docs/genai/` (`assistant-page.md`, `actions-and-tools.md`, `langgraph-agent.md`).

Gaps versus the request: tools not grouped/expandable/counted and peer agents missing; history is a flat list with no recency groups, no rename/delete/pin, no STATUS/HISTORY tabs; no model status anywhere.

## Open decisions

### D1. Per-chat tool enable/disable

Already implemented (Switch per tool, applied to the next run). Options:

- A (recommend): keep per-tool toggles, move them into the grouped expandable list with a group-level "n of m enabled" count; peer agents join as a second group. No backend change for enforcement.
- B: read-only list, remove toggles (regression of shipped behavior).
- C: also persist toggles per conversation (needs storage; not asked).
  Recommendation A.

### D2. History scope

Already: persistent per-user, newest first, auto title from first prompt, resume, new chat. Missing: grouping, rename, delete, pin. Options:

- A (recommend): add recency groups (Pinned, Today, Yesterday, Previous 7 days, Earlier; computed in the frontend), rename, delete, pin. Pin needs one nullable column.
- B: grouping only (no schema change, no write routes), defer rename/delete/pin.
- C: A plus search over history (extra backend query; defer).
  Recommendation A.

### D3. Storage

- A (recommend): extend existing `chat_sessions` with a new migration adding `pinned` (boolean, default false) and keep `title` for rename; delete removes the session row (messages cascade via the existing FK). No new table; reuses principal-scoped ownership checks.
- B: new `conversations` table. Duplicates `chat_sessions`, needs data copy; no benefit.
  Recommendation A. Delete is a hard delete (the session cannot be resumed afterwards); say so in docs.

### D4. Model health

- A (recommend): config-only status by default (provider, model ID, region or base URL, state "Configured") plus an opt-in live check `POST /v1/agents/:agent/model/check` triggered by a "Check connection" button, never on page load, 5 s timeout, cached for 30 s, result "Connected"/"Unreachable" with a generic reason. Live check probes: ollama `GET {baseUrl}/api/tags`, openai `GET {baseUrl}/models`, bedrock a `ListFoundationModels`-free approach is not possible without extra SDK dependency, so Bedrock reports "Configured" only unless the check is a minimal `ChatBedrockConverse` invoke of 1 token (costs tokens). Needs your call on Bedrock.
- B: config only; badge says "Configured", never "Connected". Cheapest, no outbound calls, no cost.
- C: live check on every panel open. Rejected: cost, latency, load on provider.
  Recommendation A with Bedrock reported as config-only (no token spend); the badge wording makes the difference explicit. Never returned: apiKey, AWS profile or credentials. A base URL is returned with userinfo and query stripped.

## Design

Common (`aws-genai-common/src/types.ts`, `@public`, additive):

- `AgentToolDescriptor` gains optional `kind?: 'action' | 'agent'` (default action) so peer agents share the endpoint and the UI groups by kind and by the action id prefix (text before the first `:`/`.` of `name`, e.g. `catalog`, `techdocs`).
- `ConversationSummary` gains `pinned?: boolean`.
- New `AgentModelStatus { provider: string; modelId?: string; region?: string; baseUrl?: string; status: 'configured'|'connected'|'unreachable'|'unknown'; checkedAt?: string; message?: string }`.

Node (`aws-genai-node`): `AgentType` gains optional `describeModel?(): AgentModelDescription` and `checkModel?(signal): Promise<...>` (optional, so third-party agent types keep compiling). LangGraph agent type implements them from its parsed config, without apiKey.

Backend:

- `Agent.listTools` also returns peer agents (`kind:'agent'`, description from the peer agent config).
- `DefaultAgentService.getModelStatus/checkModel`; routes `GET /v1/agents/:agent/model`, `POST /v1/agents/:agent/model/check` (404 for unknown agent, `httpAuth.credentials` like siblings).
- `SessionStore` gains `renameSession`, `setPinned`, `deleteSession` (all scoped by agent + principal, 404 if not owned); `getRecentConversations` returns `pinned` and sorts pinned first then newest. Routes `PATCH /v1/conversations/:agent/:sessionId` `{title?, pinned?}` (title trimmed, 1..MAX_TITLE_LENGTH, else 400) and `DELETE /v1/conversations/:agent/:sessionId`. New migration `20260901_conversation_pinned.js` (name must sort after the existing ones) adds `chat_sessions.pinned`.

Frontend (`plugins/aws-genai`):

- `AgentApi`/`AgentApiClient`: `getModelStatus`, `checkModel`, `renameConversation`, `setConversationPinned`, `deleteConversation`; update `AgentApiClient.test.ts` and mocks.
- `SidePanel.tsx`: New chat button on top; tabs STATUS and HISTORY (BUI `Tabs`). STATUS: Model card (provider, model ID, region/base URL, badge, "Check connection" button), Tools list (groups expandable with `n tools`, names, descriptions, per-tool switch from D1), Search indexes, footer chips of active groups. HISTORY: grouped list with per-row menu (Rename, Pin/Unpin, Delete with confirm), active row highlighted. Split into small components in the same folder (`ModelStatusCard.tsx`, `ToolGroups.tsx`, `ConversationHistory.tsx`, `groupConversations.ts`) and keep `SidePanel.module.css` style (BUI tokens, Remix icons like the plugin already does).
- `useAgentCatalogs.ts`: `useModelStatus`; `AssistantPage.tsx` wires handlers and refetches conversations after mutations; deleting the active conversation starts a new chat.

Docs and release: `docs/genai/assistant-page.md`, `langgraph-agent.md` (model status, privacy), plugin READMEs; changesets for `aws-genai`, `aws-genai-backend`, `aws-genai-common`, `aws-genai-node`, `aws-genai-agent-langgraph` (minor, adopter wording; mention the new migration); `yarn build:api-reports`.

## Decomposition

Two sequential FEATs: FEAT-001 backend/common/node/langgraph (data and routes); FEAT-002 frontend, docs, changesets, API reports. FEAT-002 depends on FEAT-001 types.

## Implementation plan

- [ ] 1. Common types and node interface. Files: `aws-genai-common/src/types.ts`, `aws-genai-node/src/types.ts`. Verify: `yarn tsc` from `workspaces/aws`.
- [ ] 2. LangGraph `describeModel`/`checkModel` with tests (secrets never present). Files: `aws-genai-agent-langgraph/src/LangGraphReactAgentType.ts` (+ test). Verify: `CI=true yarn test plugins/aws-genai-agent-langgraph --watchAll=false`.
- [ ] 3. Session store: migration, rename/pin/delete, ordering, tests. Files: `aws-genai-backend/migrations/20260901_conversation_pinned.js`, `src/database/SessionsStore.ts`, `SessionsStore.test.ts`. Verify: `CI=true yarn test plugins/aws-genai-backend/src/database --watchAll=false`.
- [ ] 4. Agent peer tools, service methods, routes and tests. Files: `src/agent/Agent.ts`, `src/service/DefaultAgentService.ts`, `src/service/types.ts`, `src/service/router.ts`, `conversationRoutes.test.ts`, `router.test.ts`. Verify: `CI=true yarn test plugins/aws-genai-backend --watchAll=false`.
- [ ] 5. Frontend API client, mocks, hooks. Files: `aws-genai/src/api/*`, `src/mocks`, `useAgentCatalogs.ts`. Verify: `CI=true yarn test plugins/aws-genai/src/api --watchAll=false`.
- [ ] 6. Panel components, grouping helper, page wiring, RTL tests (screen/findBy). Files: `components/AssistantPage/*`. Verify: `CI=true yarn test plugins/aws-genai/src/components/AssistantPage --watchAll=false`.
- [ ] 7. Docs, changesets, API reports, prettier, lint, tsc. Verify: `yarn tsc`, `yarn lint`, `yarn build:api-reports` (no diff afterwards).

## Digest

Verified by reading only (nothing run yet): build/test commands from the task brief; test files exist for `SessionsStore`, `conversationRoutes`, `router`, `Agent`, `AssistantPage`, `SidePanel`, `AgentApiClient`. Targets: `SidePanel.tsx` (`SidePanelProps`, `SidePanel`), `useAgentCatalogs.ts` (`useCatalog`, `useAgentTools`, `useConversations`), `router.ts` (`createRouter`), `SessionsStore.ts` (`SessionStore`, `DatabaseSessionStore`, `deriveTitle`), `Agent.ts` (`listTools`, `getGrantedActions`), `LangGraphReactAgentType.ts` (model factories near lines 184-230). Not yet verified: current test pass state, how peer agent descriptions are configured, `AgentType` file path in aws-genai-node.

## OpenSpec

This work is tracked in openspec/changes/add-aws-genai-assistant-tools-history-status (in the worktree). FEAT-002 must implement from that change and tick its tasks.md (section 2). Do not archive; the user archives after review.

Base: rebased onto origin/main a6d2f502 (includes #296 bedrock.profile; model status never exposes the profile).
