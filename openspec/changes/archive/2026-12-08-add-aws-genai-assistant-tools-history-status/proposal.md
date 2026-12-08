## Why

The Assistant page side panel lists tools as a flat set of switches, shows
conversations as an undifferentiated list, and says nothing about which model
answers. Users cannot tell which tools and peer agents an agent reaches, cannot
organise or clean up their history the way they can in Gemini, and cannot see
whether the model behind the agent is the one they expect or reachable.

## What Changes

- **Tools**: the panel groups tools (actions by id prefix, peer agents as their
  own group), shows per-group counts, descriptions, and keeps the per-tool switch.
  The tool catalogue now also lists the agent's peer agents.
- **History**: Gemini-style panel with recency groups (Pinned, Today, Yesterday,
  Previous 7 days, Earlier), rename, pin and delete, and a New chat button.
- **Model status**: a STATUS tab shows provider, model, region or endpoint and a
  state badge, with an opt-in "Check connection" action.
- Backend: conversation PATCH/DELETE routes, a `pinned` column, model status and
  check routes, optional `describeModel`/`checkModel` on the agent type.

### Decisions settled here

- **D1**: keep per-tool toggles inside grouped lists; peer agents are a second
  group. No new enforcement.
- **D2**: recency groups computed in the frontend; rename, delete, pin. No search.
- **D3**: extend `chat_sessions` with `pinned`; delete is a hard delete.
- **D4**: model status is config-only by default; a live check runs only on
  request (5 s timeout, 30 s cache). Bedrock is never probed (no token spend).

## Capabilities

### New Capabilities

- `aws-genai/model-status`: describing and optionally checking an agent's model.

### Modified Capabilities

None of the archived requirements change text. Additive requirements are
introduced under `assistant-page`, `run-scope` and `conversation-history`.

## Impact

`aws-genai` (panel UI, API client), `aws-genai-backend` (routes, session store,
migration `20260901_conversation_pinned.js`), `aws-genai-common` (types),
`aws-genai-node` (optional `AgentType` methods), `aws-genai-agent-langgraph`
(model description and check). Adopters: additive; one new migration runs on
start. Third-party agent types keep compiling. Changesets for all five packages.

## Follow-up: Gemini-style layout

The Assistant page is re-laid out like a chat app (user request: "i want a similar
layout as Gemini"). The tabbed Status/History panel is replaced by a left history
sidebar, a centered conversation (user pills, bubble-less markdown, scroll-to-bottom)
and a floating composer holding the tools, model status and connection check.
No backend or public API change; every PR #298 capability is kept.

### Decisions approved by the user (layout)

- **L1 Tools**: a "+" popover in the composer with grouped, scrollable sections and
  an "n of m tools" chip; per-tool and per-index switches stay.
- **L2 Model status**: inside the model selector popover, with the opt-in Check connection.
- **L3 Model selector**: read-only (model id and status, no switching); the agent name is the sidebar title.
- **L4 Mic and attachments**: omitted.
- **L5 Old panel**: the Status/History tabbed panel and its tests are removed.
- **L6 Legacy page**: the deprecated `AgentChatPage` renders the Assistant page; the route provides `:agentName`.
- Assumptions accepted: no sidebar footer (no avatar, name or settings gear); the filter icon toggles All/Pinned; the kebab menu holds only "New chat".

## Follow-up: tools discovered from the actions registry

User request: "the list of tools should be discovered using the action registry".
The tools an agent can use, and those the Assistant UI lists, come from the
actions registry (all `backend.actions.pluginSources`) instead of a hard-coded
name list. Decisions approved by the user:

- **T1**: `genai.agents.<name>.tools` as an object (`include`, `exclude`,
  `attributes`) replaces the `actions` name list. A list under `tools` stays the
  deprecated toolkit tools. Default: every action except destructive ones and
  `aws-genai` actions. Exclude wins over include.
- **T2**: destructive actions are hidden by default; when an adopter opts in they
  show with their switch off. No confirmation UI.
- **T3**: legacy `actions` bare names map to the unique registry ID ending in
  that name, as `include` entries, with a deprecation warning. Ambiguous or
  unmatched names are skipped with a warning. `tools` wins over `actions`.
  Removal is planned for the next release.
- **T4**: `aws-genai` actions are excluded by default so an agent cannot call
  itself; `include: ['aws-genai:*']` re-includes them. Peer agents stay their own
  group.
  Impact: `aws-genai-backend` (discovery and filtering, config schema),
  `aws-genai-node` (`AgentConfig.actionFilter`), `aws-genai-common`
  (`AgentToolDescriptor` gains `id`, `pluginId`, `attributes`), `aws-genai` (tools
  grouped by source plugin). Breaking for configs: an agent with neither `actions`
  nor `tools` now gets every non-destructive action.

## Follow-up: catalog look

The Assistant page takes the look of the Software Catalog page (user request: "the
assistant panel should look like the from the catalog"). Frontend only; no backend or
public API change. The Gemini-style conversation (centered column, user pills,
bubble-less markdown, scroll-to-bottom) stays.

### Decisions approved by the user (catalog look)

- **C1 Scope**: the whole page. The conversation sits on the page background without a card (like Gemini), with its own plain
  title header showing the conversation title or "New chat".
- **C2 Left column**: a 270 px filter column without a card: read-only Agent and Model
  fields, a search field with a clear button, a Show (All/Pinned) select, then the
  history groups as grey boxes with uppercase headers (PINNED, TODAY, YESTERDAY,
  PREVIOUS 7 DAYS, EARLIER), a count on each header and white rows. The selected row is
  highlighted; the row menu and the inline rename and delete forms stay.
- **C3 Model**: the Model field replaces the composer's model button and opens the status
  popover with Check connection. Tools stay in the composer popover.
- **C4 Layout**: no collapse rail, no stored collapse preference, no kebab menu. Under
  900 px the column opens as a drawer from a "Conversations" button. The composer is
  floating at the bottom of the centered column over the scrolling conversation.
- **C5 Header**: the framework plugin header is the breadcrumb row; a `@backstage/ui`
  `Header` shows the agent name (or the legacy page's `title`) with a primary "New chat"
  button. No support button.
