## Why

Users who search or browse the catalog must leave the page to ask the assistant
a question, and then retype what they were looking at. A chat modal on those
pages, aware of the entity, search term or filters, removes both steps.

## What Changes

- **Modal**: the Assistant conversation in a dialog, opened from the Search page,
  the catalog index and entity pages by a floating button and an entity menu item.
- **Context**: a removable chip. The browser sends references only. The backend
  validates them, reads the entity with the caller's credentials and gives the
  agent a bounded text for one run. It is not stored in turns, titles or the
  agent's saved history.
- **Config**: `genai.chatModal` (`enabled`, `agent`, `surfaces.<page>.agent`,
  `routes`) and the backend `contextAnnotations` opt-in list.
- **Hand-off**: "Open in Assistant" opens the Assistant page on the conversation
  through a `?session=` parameter.
- **Old frontend system**: `AgentChatModal` and `useAgentChatModal` exports.

### Decisions settled here

- **D1**: floating button mounted by an app root element, filtered by route, plus an entity menu item.
- **D2**: context travels as references in a new optional `context` field on chat requests and is resolved by the backend.
- **D3**: centered dialog, no history column, full screen on narrow viewports.
- **D4**: agent set by config with per-page overrides; no selector in the modal.
- **D5**: new frontend system extensions; legacy gets a component and a hook.

## Capabilities

### New Capabilities

- `aws-genai/chat-modal`: the modal, its context and its configuration.

### Modified Capabilities

- `aws-genai/assistant-page`: opens a conversation named by a `?session=` parameter.

## Impact

`aws-genai` (modal, API, extensions, config), `aws-genai-backend` (context
validation and resolution, config), `aws-genai-common` (`ChatContext`),
`aws-genai-node` (optional run context option), `aws-genai-agent-langgraph`
(prompt modifier only). Adopters: additive, no configuration required. Changesets
for the five packages.
