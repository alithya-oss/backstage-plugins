# AWS GenAI chat modal: requirements and design

Status: FINAL. The user chose the recommended option for all five decisions (1A, 2B, 3A, 4B, 5A); see the decisions log in section 5. Section 3 keeps the options for the record.

Base: written against `origin/main` 9350fad2 (LangChain 1.x upgrade #305 merged). The worktree `.worktrees/aws-genai-chat-modal` is still at 22232ac8 with no commits. The fast-forward and `yarn install --immutable` were blocked by the tool sandbox in this step and are NOT done: the implementation step must run `git merge --ff-only origin/main` (or rebase), then `yarn install --immutable` at the worktree root and in `workspaces/aws`. Between 22232ac8 and 9350fad2 the only change in `aws-genai`, `aws-genai-backend` and `aws-genai-common` is one line in `aws-genai-backend/package.json`, so the frontend and backend sections below do not shift.

Workspace: `workspaces/aws`. Packages: `plugins/aws-genai` (frontend), `plugins/aws-genai-backend`, `plugins/aws-genai-common`, dev app `packages/app`. `plugins/aws-genai-agent-langgraph` is touched only in `src/util/modifier.ts`, `src/LangGraphReactAgentType.ts` and their tests (per-run context injection); `aws-genai-node` gets one additive option type.

## 1. Requirements

### Summary

Add a chat modal for the GenAI assistant that a user can open without leaving the Search page, the Software Catalog index, or a catalog entity page. The modal reuses the Assistant page conversation UI, knows where it was opened, and can hand the conversation over to the full Assistant page.

### Assumptions

- A1. "Search" means the search page (`/search`). The sidebar `SidebarSearchModal` is out of scope unless decision 1 says otherwise.
- A2. "Catalog" means the catalog index (`/catalog`). "Entity pages" means `/catalog/:namespace/:kind/:name` and all its tabs.
- A3. The new frontend system is the primary target. The legacy system gets a component export only (decision 5).
- A4. Modal chats are real conversations (stored by the backend like Assistant chats).
- A5. The Assistant page keeps its route, behaviour and tests.

### Functional requirements

- FR1. The user can open the modal from the search page, the catalog index and every catalog entity page.
- FR2. The modal shows the conversation, the composer with the "+" tools popover, the model status and a New chat action. It has no history column.
- FR3. The modal sends the surface context (entity, search term, catalog filters) to the agent. The user can see it and remove it before sending.
- FR4. The modal offers starter prompts matching the context.
- FR5. The modal uses a configured agent (decision 4). The default agent is `general`.
- FR6. A modal conversation can be opened in the full Assistant page ("Open in Assistant").
- FR7. The modal can be switched off by config, and per surface.
- FR8. The legacy frontend system can render the same modal (decision 5).

### Non-functional requirements

- NFR1. Security: no credentials, AWS profile names or provider details reach the browser. The browser sends references (entity ref, search term, filters), never entity bodies. The backend resolves entity data with the caller's credentials so catalog permissions apply.
- NFR2. The modal code and its dependencies load lazily. Pages that never open it do not pay for markdown, highlight.js or assistant-ui.
- NFR3. Accessible: focus is trapped while open, Escape closes, focus returns to the trigger, the trigger has an accessible name.
- NFR4. Narrow viewports: the modal is full-screen under the existing narrow breakpoint (`useNarrowViewport`).
- NFR5. Closing the modal while a run streams must not abort it silently: see Edge cases.

### Acceptance criteria

1. On `/search`, `/catalog` and `/catalog/default/component/<name>` a visible control opens the modal. On other routes no floating control is rendered.
2. The modal shows a conversation, a composer with the "+" tools popover, model status with Check connection, and "New chat". It does not render the history column.
3. Sending a message streams an answer with the same rendering as the Assistant page (markdown, code highlighting, tool cards, Copy/Download per answer).
4. Opened from an entity page, a context chip shows the entity ref. The agent answer to "who owns this?" is correct for that entity without the user typing the ref.
5. Removing the chip makes the next request carry no `context` (verified by request body in a test).
6. A user who cannot read an entity (catalog permission) gets no entity data in the answer. The backend returns the context as unresolved and the run continues without it.
7. The `/v1/chat` request body contains only `context.kind`, `entityRef`, `searchTerm`, `filters`. No entity annotations, owners or tokens are sent by the browser.
8. The user turn stored in history and the conversation title do not contain the context text.
9. "Open in Assistant" navigates to the Assistant page with that conversation loaded and the modal closed.
10. With `genai.chatModal.enabled: false` no trigger or modal is mounted.
11. With a surface agent override, requests from that surface carry that `agentName`.
12. The Assistant page tests pass unchanged. `yarn tsc:full`, `yarn lint` and `yarn build:api-reports` pass in `workspaces/aws`.
13. New unit tests cover: context builder per surface, route matching of the FAB, modal open/close/hand-off, backend context validation and rendering, and the prompt modifier with a run context.
14. The checkpointed thread of a modal conversation contains no context text (asserted on the messages the agent receives in `messages`, and by the modifier test).

### Out of scope

- A history column, rename/pin/delete inside the modal.
- Persisting the context on the stored session (backlog, see decision 2 limits).
- Agent selection by the end user inside the modal (unless decision 4 chooses it).
- Changes to `aws-genai-agent-langgraph` beyond the per-run context injection.
- Adding the modal to TechDocs, the scaffolder or other plugins' pages.
- Voice input, file attachments, multi-modal.

## 2. What exists today (explored)

- `plugins/aws-genai/src/plugin.tsx` creates the plugin with `extensions` from `src/extensions/` (`agentApi`, `agentChatPage`, `assistantPage`). Routes: `rootRouteRef`, `assistantRouteRef` (`/aws-genai-assistant/:agentName`).
- `AssistantPageContent` (src/components/AssistantPage/AssistantPage.tsx) takes `agentName` from `useParams`, and in one component owns: `useAgentTools`, `useSearchIndexes`, `useConversations`, `useModelStatus`, the per-chat tool switches (`switchedOff`, `switchedOn`, `disabledIndexes`), `useAssistantThread` + `useExternalStoreRuntime`, history actions and the drawer. It renders `HistorySidebar`, `Thread` and `Composer`.
- `useAssistantThread` calls `agentApi.chatStream({userMessage, sessionId, agentName, enabledActions, enabledSearchIndexes, toolResults: true})`.
- Backend `POST /v1/chat` in `aws-genai-backend/src/service/router.ts` validates `enabledSearchIndexes` only, resolves credentials with `httpAuth`, then `DefaultAgentService.stream(userMessage, options)`. `recordTurns` stores the raw `userMessage`, and `SessionsStore.deriveTitle` titles a conversation from its first stored user prompt (80 chars). So a prompt prefix would leak into history and titles. This drives decision 2.
- `ChatRequest` is in `aws-genai-common/src/types.ts`.
- Installed Backstage packages expose what is needed: `AppRootElementBlueprint`, `ApiBlueprint`, `dialogApiRef`, `PluginHeaderActionBlueprint`, `PluginWrapperBlueprint` (`@backstage/frontend-plugin-api`); `EntityContextMenuItemBlueprint` (`@backstage/plugin-catalog-react/alpha`, params `useProps`, `icon`, `filter`, no inputs); `useSearch` (`@backstage/plugin-search-react`) and `useEntityList` (`@backstage/plugin-catalog-react`). The catalog index and search page extensions expose no input for action buttons (search page inputs: `pages`, `items`, `resultTypes`, `searchFilters`). So a trigger on those two pages cannot be a plugin-owned extension attached to them.
- On `origin/main` the agent module uses `@langchain/core` 1.x and `createReactAgent` (`aws-genai-agent-langgraph/src/LangGraphReactAgentType.ts`). `stream()` pushes the agent system prompt only when `newSession` is true and always pushes the `HumanMessage(userMessage)`; both are saved by the checkpointer under `thread_id = sessionId`. The agent is rebuilt on every `stream()` call and gets `prompt: createPromptModifier(messagesMaxTokens)` only when `messagesMaxTokens` is configured (`src/util/modifier.ts`). The `prompt` function's return value is what the model sees for that call and is not written back to the checkpoint. `Agent.stream` (backend) passes `agentOptions` (everything except `enabledActions` and `searchScope`) straight to `AgentType.stream`, whose option type lives in `aws-genai-node/src/types.ts`.
- Dev app `packages/app/src/App.tsx` is `createApp({features: [catalogPlugin, awsGenAiPlugin, navModule]})`.

## 3. Open decisions

Each decision gives options, a mock and a recommendation. "Rec." marks the recommended option.

### Decision 1: Trigger

Options:

- 1A (Rec.) Floating action button (FAB) mounted app-wide by an app root element, rendered only on matched routes (`/search`, `/catalog`, `/catalog/:ns/:kind/:name`), plus an "Ask the assistant" item in the entity page context menu. Route patterns are configurable.
- 1B Only per-surface buttons: entity context menu item; for search/catalog a button placed by an adopter in their own page code. No default control on search and catalog because those pages expose no extension input.
- 1C 1A plus a global keyboard shortcut (Ctrl/Cmd+Shift+K) that opens the modal on any route.

```
Search page                         Entity page
+----------------------------+      +--------------------------------+
| Search            [query ] |      | component: payments-api   [⋮]  |
| results ...                |      |                       +--------+
|                            |      |                       |Ask the |
|                      (✦)   |      | Overview  CI  Docs    |assistant|
+----------------------------+      |                  (✦) +--------+
 (✦) = floating button, bottom-right
```

Recommendation 1A. It is the only option that works on search and catalog out of the box without patching other plugins. The entity menu item is discoverable where users already look for entity actions. App-wide mount with route filtering keeps one modal instance and one state. A global shortcut (1C) collides with browser and Backstage shortcuts and with the search modal; leave it as a follow-up behind config `genai.chatModal.shortcut`, not built now.

### Decision 2: Context

Options for transport:

- 2A Prompt prefix glued to the first message by the frontend. Simple, but the context lands in the stored turn, in the title (first 80 chars), in the history list and in any export. The browser also assembles entity data, so it would need to read annotations itself.
- 2B (Rec.) New optional `context` field on `ChatRequest`, holding references only. The backend validates it, resolves the entity with the caller's credentials through the catalog service, renders a bounded preamble and passes it to the agent run as per-run system context. It is not stored in the turn and not used for the title.
- 2C 2B plus context stored on the session at creation so a later "Open in Assistant" keeps it. Needs a DB migration and a session schema change.

Context content (2B):

| Surface | Sent by browser                         | Resolved by backend                                                                                                                            |
| ------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| entity  | `{kind:'entity', entityRef}`            | name, kind, title, description, owner, system, lifecycle, `metadata.annotations` allowlist (see Config), via `catalog` with caller credentials |
| search  | `{kind:'search', searchTerm, filters?}` | nothing, only the term and the type filters                                                                                                    |
| catalog | `{kind:'catalog', filters}`             | nothing, only the active filters (kind, type, owner, lifecycle, tags, user)                                                                    |

Visibility: a removable chip above the composer. Starter prompts depend on the kind (examples below). The chip is on by default and removing it affects the next request and all after it in that modal session.

```
+------------------------------------------------+
| ✦ Assistant · general              ⤢  New  ✕  |
|------------------------------------------------|
|  Context: [component:default/payments-api  ×]  |
|                                                |
|   How can I help?                              |
|   [Summarize this component]                   |
|   [Who owns it and how do I reach them?]       |
|   [What does it depend on?]                    |
|                                                |
| +--------------------------------------------+ |
| | Ask about payments-api...            [+] ▶ | |
| +--------------------------------------------+ |
+------------------------------------------------+
```

Recommendation 2B. It keeps history and titles clean, enforces permissions on the server, and sends no entity data from the browser (NFR1). Cost: one backend change (request field, validation, resolver, injection point in the agent run). 2C is backlogged. Known limit of 2B: after "Open in Assistant" follow-up questions have no context.

### Decision 3: Modal scope and UI

Options:

- 3A (Rec.) Centered dialog (`@backstage/ui` Dialog), 760 px wide, up to 80 vh high, full-screen under the narrow breakpoint. Contains the header (agent name, model status chip, Open in Assistant, New chat, Close), the shared `Thread`, the context chip and the shared `Composer`.
- 3B Right-side drawer, 480 px, page stays visible and interactive.
- 3C Docked bottom-right panel (chat-widget style), non-blocking.

Reused as-is: `Thread` (conversation rendering), `Composer` and `ComposerToolsPopover`, `ModelStatusCard` (compact variant), `RunErrorBanner`, `useAssistantThread`, `useAgentTools`, `useSearchIndexes`, `useModelStatus`. Omitted: `HistorySidebar`, conversation drawer, card title row.

Saved to history: yes (A4). The modal creates normal sessions, so they show up in the Assistant page history. "Open in Assistant" appears once the backend reported a `sessionId`. It navigates to `/aws-genai-assistant/<agent>?session=<id>`; the Assistant page learns to open that conversation through the existing `selectConversation`. That is the only behavioural addition to the page and it is inert without the query parameter.

Recommendation 3A. The request says "modal"; BUI's Dialog gives focus trap, Escape and scroll lock for free; the Assistant `Thread` was built for a centered column of this width. 3B/3C are better for "look at the page while asking", but the page and the modal would then compete for focus and the search page re-renders under the chat. Candidate follow-up if users ask.

```
+--------------------------------------------------------------+
| ✦ general · Claude Sonnet ● ready      [Open in Assistant] ✕ |
|--------------------------------------------------------------|
| Context: [component:default/payments-api ×]                  |
|                                       ( Who owns this? )     |
| The owner is **team-payments** (group:default/team-payments).|
| ...                                                          |
|--------------------------------------------------------------|
| [+]  Ask about payments-api...                          [▶]  |
+--------------------------------------------------------------+
```

### Decision 4: Agent choice

Options:

- 4A Fixed `general` agent in code.
- 4B (Rec.) Configurable: `genai.chatModal.agent` (default `general`) with optional per-surface overrides `genai.chatModal.surfaces.{search,catalog,entity}.agent`. No selector in the modal; the header shows the agent name read-only, as the Assistant page does.
- 4C User-selectable agent dropdown in the modal header.

Recommendation 4B. Adopters can give entity pages a technical agent and search a lighter one without code. Per-agent tools and prompts already live in `genai.agents.<name>`. 4C needs an agents list endpoint (none exists: the page gets the agent from the URL) and exposes agents an admin did not intend for these surfaces. The configured name is validated by the backend like any `agentName` (unknown agent returns 404, shown as a run error).

### Decision 5: Extension mechanics

New frontend system, recommended set:

- `ApiBlueprint` `chatModalApi` (`chatModalApiRef`): `open({surface, context?, agentName?})`, `close()`. Implementation holds a small observable state.
- `AppRootElementBlueprint` `chat-modal-host`: renders the lazy modal bound to `chatModalApi`, and the route-filtered FAB. Mounted once, under the router and inside the app API context, so `useLocation`, `useApi` and the catalog client are available.
- `EntityContextMenuItemBlueprint` `entity-chat`: `useProps()` returns the title and an `onClick` that calls `chatModalApi.open({surface:'entity', context:{kind:'entity', entityRef}})`. It runs inside `EntityProvider`, so the entity comes from `useEntity()` and not from the URL. Filter: `kind` allowlist optional through the blueprint `filter` config.
- FAB on search and catalog reads context from the URL because it lives outside the page's providers: search term from `?query=`, catalog filters from `?filters[...]` (the catalog index and search page both sync their state to those parameters). The route-to-surface table is a pure function, unit tested.
- A dependency on `@backstage/plugin-catalog-react` is added to `aws-genai` (alpha import for the menu item, plus `useEntity`), plus `@backstage/plugin-search-react` only if a hook is needed (not needed with URL-derived context, so not added).
- New route ref: none needed. "Open in Assistant" uses the existing `assistantRouteRef`.

Alternatives considered: `PluginHeaderActionBlueprint` (scoped to the providing plugin's own pages, so it cannot reach the search or catalog headers) and `PluginWrapperBlueprint` (same plugin scope); a module for `search`/`catalog` that wraps their pages (couples this plugin to internals of two others and breaks on their upgrades).

Legacy system: 5A (Rec.) export `AgentChatModal` (component taking `{open, onClose, surface, context?, agentName?}`) and `useAgentChatModal()` from `legacy.ts`, so adopters mount the trigger where they like (for example in `EntityLayout` actions or `SearchPage`). No auto-mounting. 5B no legacy export. Recommendation 5A: low cost, because the modal body is the same component; it is a thin wrapper and avoids forcing legacy users to migrate for this feature.

## 4. Technical design (assuming all recommendations)

### Overview

The modal body is a new `ChatModal` component. To avoid duplicating the Assistant page, the state that `AssistantPageContent` owns for the conversation (tools, search indexes, model status, per-chat switches, `useAssistantThread`, runtime) is extracted into a hook `useAssistantChat(agentName, options)` in `src/components/AssistantPage/useAssistantChat.ts`. `AssistantPageContent` is rewired to call it and keeps its history, drawer and header logic. `ChatModal` calls the same hook and renders `Thread`, `Composer`, `ModelStatusCard`. A backend `context` field carries the surface context.

Stack (locked on approval): TypeScript, React 18, `@backstage/frontend-plugin-api` new frontend system, `@backstage/ui` (Dialog, Button, Text), CSS modules with `--bui-*` tokens, `@assistant-ui/react` runtime already in use, `@remixicon/react` icons. Backend: Express router in `aws-genai-backend`, catalog read through `@backstage/catalog-client` with the `catalogService` core service.

### Frontend changes (`plugins/aws-genai`)

Files to add:

- `src/components/ChatModal/ChatModal.tsx`: dialog, header, context chip, starter prompts, `Thread` + `Composer`. Props: `{isOpen, onClose, request: ChatModalOpenRequest}`.
- `src/components/ChatModal/ChatModal.module.css`: sizing (`width: min(760px, 100vw)`, `height: min(80vh, 100dvh)`, full-screen under the narrow breakpoint), tokens only.
- `src/components/ChatModal/ContextChip.tsx`, `StarterPrompts.tsx`, `starterPrompts.ts` (static per `kind`).
- `src/components/ChatModal/surfaces.ts`: `surfaceForPath(pathname)` and `contextFromLocation(surface, location)`. Pure functions.
- `src/components/ChatModal/ChatModalHost.tsx`: subscribes to `chatModalApi`, renders FAB (`@backstage/ui` Button, `RiSparklingLine`, accessible name "Ask the assistant") and lazy `ChatModal` (`React.lazy` + `Suspense`).
- `src/components/AssistantPage/useAssistantChat.ts`: extracted hook (move, no behaviour change).
- `src/api/ChatModalApi.ts`: `chatModalApiRef`, `ChatModalApi`, `DefaultChatModalApi`, `ChatModalOpenRequest`.
- `src/extensions/chat-modal.tsx`: `chatModalApi`, `chatModalHost`, `entityChatMenuItem`.
- Tests next to each (see Testing).

Files to modify:

- `src/components/AssistantPage/AssistantPage.tsx`: use `useAssistantChat`; read optional `?session=` and call `selectConversation` once on mount.
- `src/components/AssistantPage/useAssistantThread.ts`: add `context?: ChatContext` option, forwarded into `chatStream`. `Thread`/`Composer` unchanged.
- `src/extensions/index.ts`: add the three extensions.
- `src/legacy.ts` and `src/index.ts`: export `AgentChatModal`, `useAgentChatModal`, types. Legacy plugin registers `chatModalApiRef` factory (as it does `agentApiRef`).
- `package.json`: add `@backstage/plugin-catalog-react`; `config.d.ts`: add the `chatModal` block with `@visibility frontend`.
- `plugins/aws-genai/README.md`: usage and config.
- `workspaces/aws/.changeset/<name>.md`: minor bump for `aws-genai`, `aws-genai-backend`, `aws-genai-common` in adopter language.
- `report-api.md` files via `yarn build:api-reports`.

Dev app: no code change needed for the FAB and the menu item (the plugin is already a feature). Add the `genai.chatModal` block to `app-config.yaml` to show the knobs.

State and lifecycle:

- `DefaultChatModalApi` keeps `{isOpen, request}`, exposes `subscribe`, `open`, `close`. `open` while open replaces the request only when the context key differs, otherwise it just focuses.
- One modal chat per open request. `ChatModal` is keyed by agent; closing keeps the thread state in the host while the app lives (reopening on the same surface shows the same conversation). "New chat" resets. Opening from a different entity or surface starts a new conversation, because a conversation is tied to its context; the user is not asked.
- Hand-off: "Open in Assistant" calls `useAppNavigate()` with `assistantRouteRef` params `{agentName}` and `?session=<id>`, then `close()`.

### Backend and common changes

- `aws-genai-common/src/types.ts`: add to `ChatRequest` an optional `context?: ChatContext`:

```ts
export type ChatContext =
  | { kind: 'entity'; entityRef: string }
  | { kind: 'search'; searchTerm?: string; filters?: Record<string, string[]> }
  | { kind: 'catalog'; filters?: Record<string, string[]> };
```

- `aws-genai-backend/src/service/router.ts`: validate `context` before credentials are used for anything else (see Validation). Pass it through to `agentService.stream`.
- `DefaultAgentService.stream`: new option `context`. A new module `src/service/chatContext.ts` exports `resolveChatContext(context, {catalog, credentials, logger, config}) => Promise<string | undefined>`. It returns a text block such as `The user opened the assistant from the entity page of component:default/payments-api. Entity facts: ...`, hard-capped at 2000 characters. The service passes it to `agent.stream` in the existing options object as `runContext?: string` (next to `userEntityRef`). `recordTurns` still receives only the raw `userMessage`, so history and titles are untouched.
- Injection point (decided): per-run system context through the `prompt` modifier, not through the message list. Choices considered: (a) glue the text to the `HumanMessage`: it is saved in the checkpoint, repeats on every turn, and cannot be withdrawn when the user removes the chip; (b) push a `SystemMessage` into `messages`: also checkpointed, and the system prompt is only pushed on a new session so an existing thread would accumulate stale contexts; (c) (chosen) have the `prompt` function prepend the context on every model call of that run only. The model sees the context for the current run, the checkpoint never contains it, and a removed chip simply stops being sent.
- `aws-genai-node/src/types.ts`: add optional `runContext?: string` to the `AgentType.stream` options (documented as "text shown to the model for this run only, never stored"). Additive, so other agent types ignore it.
- `aws-genai-agent-langgraph` (minimal, necessary touch of a package the task normally avoids; the parent requires this injection point): in `src/util/modifier.ts`, change `createPromptModifier(maxTokens)` to `createPromptModifier(maxTokens: number | undefined, runContext?: string)`. When `maxTokens` is set it trims as today. After trimming, when `runContext` is set: if the first message is a `SystemMessage`, replace it with a new `SystemMessage` whose content is `${first.content}\n\n${runContext}`; otherwise prepend a new `SystemMessage(runContext)`. One system message keeps Bedrock Converse and Anthropic happy (they want the system content first and merged). The context is added after trimming, so it does not count against `messagesMaxTokens` and is capped at 2000 characters by the backend. In `LangGraphReactAgentType.stream`, build the `prompt` function when `messagesMaxTokens` is set OR `options.runContext` is set (today it is `undefined` without `messagesMaxTokens`), and pass `options.runContext`. When neither is set behaviour is identical to today. Add unit tests in `modifier.test.ts`: context merged into the first system message, prepended when none, untouched when absent, not counted in trimming, trimming still drops a cancelled human message.
- Entity resolution: `catalogService.getEntityByRef(ref, {credentials})`. The service uses the caller's credentials, so catalog permissions apply. Only a fixed set of fields is rendered: kind, name, title, description, `spec.owner`, `spec.type`, `spec.lifecycle`, `spec.system`, tags and the annotations whitelisted in `genai.chatModal.contextAnnotations` (default none; annotation values can hold URLs or internal ids, so adopters opt in). Credentials, tokens, profile names and AWS provider data are never read here.
- Config (`aws-genai-backend/config.d.ts` and `aws-genai/config.d.ts`):

```yaml
genai:
  chatModal:
    enabled: true # frontend, default true
    agent: general # frontend, default 'general'
    surfaces: # frontend, optional per-surface agent
      entity: { agent: general }
    routes: # frontend, optional route patterns for the FAB
      - /search
      - /catalog
      - /catalog/:namespace/:kind/:name
    contextAnnotations: [] # backend only, annotation keys that may be shown to the agent
```

Frontend-visible keys contain no secrets. `contextAnnotations` is backend-only visibility.

### Validation of external inputs

| Input                                   | Required                    | Type and limits                                                                                                        | On failure                                                                                                                    |
| --------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `context` (request body)                | optional                    | object with `kind` in `entity`, `search`, `catalog`                                                                    | 400 `context.kind must be one of entity, search, catalog`                                                                     |
| `context.entityRef`                     | required when `kind=entity` | string, parsed by `parseEntityRef`, at most 255 chars                                                                  | 400 `context.entityRef is invalid`                                                                                            |
| `context.searchTerm`                    | optional                    | string, at most 500 chars                                                                                              | 400                                                                                                                           |
| `context.filters`                       | optional                    | object, at most 10 keys, each key at most 50 chars, each value a string array of at most 20 items of at most 100 chars | 400                                                                                                                           |
| `agentName` from config (frontend)      | optional                    | non-empty string                                                                                                       | invalid value falls back to `general`, logged `warn` once in the console                                                      |
| `?session=` (Assistant page)            | optional                    | non-empty string                                                                                                       | ignored when absent; when the conversation does not exist the existing open-error banner shows `getConversationTurns` failure |
| URL-derived search term / filters (FAB) | optional                    | truncated client-side to the same limits                                                                               | silently truncated; unknown filter keys dropped                                                                               |

Layer ownership: the backend owns every limit above, because the browser is untrusted. The frontend truncates only to avoid avoidable 400s. Permission enforcement is owned by the catalog (called with user credentials), not by this plugin. Invariant "context is never stored in a turn, a title or the checkpoint" is owned by the backend: `DefaultAgentService` passes `userMessage` alone to `recordTurns`, and the context travels only as `runContext`, which the agent module injects in the `prompt` function. Both are covered by tests.

### Error handling

| Operation                                                | Failure                                | Class                                | Caller receives                                                                                    | Logging                                    |
| -------------------------------------------------------- | -------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `/v1/chat` context validation                            | malformed `context`                    | recoverable                          | HTTP 400 with message, shown as run error banner (`agent`)                                         | none                                       |
| Entity lookup for context                                | not found, no permission, catalog down | recoverable                          | run continues without entity facts; preamble says "the entity could not be read"                   | `warn` with entity ref and status, no body |
| Entity lookup timeout                                    | over 3 s                               | recoverable                          | same as above                                                                                      | `warn`                                     |
| Agent type ignores `runContext` (third-party agent type) | context unsupported                    | recoverable                          | the run proceeds without context, answers are generic                                              | none                                       |
| Unknown agent from config                                | `getActualAgent` throws NotFound       | fatal for the run                    | HTTP 404 shown in the banner                                                                       | existing behaviour                         |
| Chat stream failure                                      | transport or `ErrorEvent`              | recoverable (retry by sending again) | banner via existing `RunErrorBanner`                                                               | existing behaviour                         |
| Lazy modal chunk load                                    | import fails                           | recoverable                          | FAB shows an alert toast via `alertApi`/`toastApi` "The assistant could not be loaded. Try again." | `console.error`                            |
| Open in Assistant                                        | no `sessionId` yet                     | not possible                         | button disabled until the first `ResponseEvent`                                                    | none                                       |
| Open in Assistant                                        | conversation missing on page           | recoverable                          | existing open-error banner                                                                         | none                                       |
| Model status / tools / indexes fetch                     | HTTP error                             | recoverable                          | existing per-section error state in `useAgentCatalogs`                                             | existing behaviour                         |

### Edge cases

- Closing while a run streams: the thread lives in the host, so the run continues and the FAB shows a running indicator; reopening shows the progress. Navigating to another surface with a different context aborts the old run (`useAssistantThread` already aborts on unmount/new conversation).
- Route change while the modal is open on an entity page: the modal keeps its original context (chip shows the original entity). The user starts a new chat to switch.
- Entity pages for kinds with no catalog entity (404 pages): the FAB is hidden when `surfaceForPath` matches but the page 404s; accepted, the chip would show an unresolved entity message.
- Search term empty: no search chip, generic starter prompts.
- Catalog filters empty: chip reads "Catalog (all entities)".
- FAB overlapping the existing Backstage "feedback" or other floating controls: configurable position is out of scope; the FAB uses a fixed offset above the page footer.
- Two tabs: sessions are per user in the backend, no cross-tab state.
- Permission-denied entity: the chip shows the ref (the user typed or navigated there), the backend returns no facts.
- Reduced motion: no animation beyond the dialog's.

### Testability

Unit: `surfaceForPath`, `contextFromLocation`, starter prompts, `DefaultChatModalApi`, `resolveChatContext` (fake catalog), request validation, `useAssistantThread` forwarding `context`. Component (React Testing Library, `@backstage/frontend-test-utils`, `screen` and `.findBy*` queries, no test ids): `ChatModal` renders thread and composer, no history; chip removal; Open in Assistant disabled then enabled; FAB visibility per route; entity context menu item calls the API. Backend: router test for 400s and for passing `context`; service test that `recordTurns` receives the raw message and the preamble reaches the agent. Integration (manual in dev app): the three surfaces. `AssistantPage` existing tests must pass unchanged after the hook extraction.

### Implementation order

1. Extract `useAssistantChat`, rewire `AssistantPageContent`, run its tests.
2. Fast-forward the worktree to `origin/main`, `yarn install --immutable` at the root and in `workspaces/aws`.
3. Common type + backend context (validation, resolver, `runContext` option) + `aws-genai-node` type + langgraph `createPromptModifier` change, with tests.
4. `ChatModalApi`, `ChatModal`, host, extensions, `useAssistantThread` context option.
5. `?session=` on the Assistant page, Open in Assistant.
6. Config schema, README, changeset, API reports, dev app config.
7. Legacy exports.

## 5. Decisions log

| #   | Decision            | Chosen | Notes                                                                                                                                                                                                                                                                                 |
| --- | ------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Trigger             | 1A     | App-wide, route-filtered floating button (routes configurable) on search, catalog and entity pages, plus an "Ask the assistant" entity context-menu item. No keyboard shortcut.                                                                                                       |
| 2   | Context             | 2B     | Reference-only `context` on `ChatRequest`, resolved by the backend with the caller's credentials, injected per run through the `prompt` modifier, not stored in turn, title or checkpoint. Removable chip, per-kind starter prompts. Persisting context on the session is backlogged. |
| 3   | Modal scope and UI  | 3A     | Centered BUI Dialog, 760 px, full-screen on narrow screens. Reuses Thread, Composer, tools popover, compact model status. No history column. Sessions saved; "Open in Assistant" via `?session=<id>`.                                                                                 |
| 4   | Agent choice        | 4B     | `genai.chatModal.agent` (default `general`) with optional per-surface overrides; agent name shown read-only.                                                                                                                                                                          |
| 5   | Extension mechanics | 5A     | `ApiBlueprint` + `AppRootElementBlueprint` host + `EntityContextMenuItemBlueprint`; legacy gets `AgentChatModal` and `useAgentChatModal()` exports, no auto-mount.                                                                                                                    |
