## Context

Today `Agent.listTools` returns only granted actions; `AgentType` exposes no model
information; `chat_sessions` has `title` but no pin; no route renames or deletes a
conversation. The panel (`SidePanel.tsx`) is presentational, state lives in
`AssistantPage.tsx`.

## Decisions

- **D1 Tools (A)**: toggles stay; `AgentToolDescriptor.kind` (`action`|`agent`)
  lets the UI group. Peer agents are listed but the existing enable list only
  governs actions, so no enforcement changes.
- **D2 History (A)**: grouping in the frontend from `lastActivity`; backend adds
  rename, pin, delete. Search over history is deferred.
- **D3 Storage (A)**: `chat_sessions.pinned boolean default false`, new migration
  sorting after existing ones. Rename updates `title`. Delete removes messages and
  the session in one transaction, scoped by agent and principal.
- **D4 Model health (A)**: `AgentModelStatus` from `describeModel()` (config only,
  never apiKey or profile; baseUrl stripped of userinfo, query, fragment).
  `POST .../model/check` calls `checkModel(signal)`: ollama `GET {baseUrl}/api/tags`,
  openai `GET {baseUrl}/models` with the key, 5 s timeout, generic failure message.
  Bedrock returns `configured` without any call. Results cached 30 s per agent.

## Routes

`GET /v1/agents/:agent/model`, `POST /v1/agents/:agent/model/check`,
`PATCH|DELETE /v1/conversations/:agent/:sessionId`. PATCH body `{title?, pinned?}`,
title trimmed 1..80 else 400; not-owned or unknown yields 404.

## Risks

Hard delete is irreversible (documented). The model check is an outbound request
to an admin-configured URL, only on user request, with a short timeout.

## Layout (Gemini-style) decisions

Approved L1 to L6 as in the proposal. History moves to a left `<nav>` sidebar
(search by title, All/Pinned filter, collapse to a rail remembered in
`localStorage` key `aws-genai.sidebar.collapsed`, floating drawer under 900 px,
no profile footer). The thread is a
48rem centered column with a `ThreadPrimitive.ScrollToBottom` button the primitive
disables at the bottom. The composer is a floating card (`+`, tools chip, read-only
model button, Send/Cancel) with a disclaimer line. The enabled tool/index lists are
still computed once in `AssistantPageContent`. The legacy export has no old default
agent name to fall back to (the old page threw without `:agentName`), so it uses the route.

## Tools from the actions registry

`Agent.getGrantedActions` lists the registry through the actions service and
applies `selectActions` (`src/tools/actionFilter.ts`): exclude, then include
(globs on the action ID), then attributes, then the defaults (no destructive, no
`aws-genai` unless an include matches). Legacy `actions` names are resolved
against the same list. The tool catalogue, runs and search-index coverage all use
this one function, so they agree. `AgentToolDescriptor` keeps `name` for older
clients and adds `id`, `pluginId` and `attributes`. The frontend keys switches and
`enabledActions` by `id` (falling back to `name`), groups by `pluginId`, and starts
destructive tools switched off. The backend matches `enabledActions` by id or name.
`getSearchIndexes` is now async because coverage depends on the registry.
`tools` is read as an object filter or a string list (toolkit tools), so the
existing toolkit configuration keeps working.

## Layout (catalog look) decisions

Supersedes the sidebar, rail and floating-composer parts of the Gemini-style layout.
`AssistantPageContent` renders a `Header` (title, primary New chat button) and a
`Container` with a CSS grid: a 270 px filter column (`HistorySidebar`) and a fluid, card-less
conversation area on the page background (plain title header, `Thread`, floating `Composer`; no card, like Gemini). The grid is one
column under 900 px (`NARROW_QUERY`), where the column opens in a drawer from a
"Conversations" button and closes on selection. The collapse state and the
`aws-genai.sidebar.collapsed` key are gone. `UserListPicker` and `CatalogFilterLayout`
are reproduced with CSS modules and `--bui-*` tokens because they are bound to the
entity list and MUI; no dependency is added. The legacy `AgentPage` passes its `title`
to `AssistantPageContent` so a single header renders. The tools popover logic is not
touched.

**Markdown answers (FEAT-005).** `MarkdownContent` gains an opt-in `copyableCode`
flag (used for answers only, since tool results already have their own copy
button). `MessageActions` reads the answer text from the assistant-ui message
state and is empty while the message is running. Downloads go through a Blob and
an object URL; the name is `<slug of title>-YYYY-MM-DD-HHmm.md` in local time.
