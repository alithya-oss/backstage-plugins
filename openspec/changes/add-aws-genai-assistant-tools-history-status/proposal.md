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
- Assumptions accepted: sidebar footer with avatar and name and no settings gear; the filter icon toggles All/Pinned; the kebab menu holds only "New chat".
