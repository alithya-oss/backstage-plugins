## Context

The modal must work on pages that expose no extension input (search, catalog
index) and must not leak page context into stored history or titles, because
the stored user turn is the source of conversation titles.

## Decisions

- **Trigger (D1)**: an app root element renders a floating button on configured
  routes; an entity context menu item covers entity pages. Rejected: per-page
  buttons only (no default on search and catalog) and a global shortcut
  (collides with browser and Backstage shortcuts).
- **Context (D2)**: `ChatRequest.context` holds references: `entity` with
  `entityRef`, `search` with `searchTerm` and `filters`, `catalog` with
  `filters`. Rejected: a prompt prefix (lands in turns, titles and exports) and
  storing context on the session (needs a migration; backlog).
- **UI (D3)**: `@backstage/ui` Dialog, 760 px wide, reusing the Assistant thread
  and composer through a shared chat hook. The hook sits above the dialog so a
  stream survives closing it.
- **Agent (D4)**: `genai.chatModal.agent` with per-page overrides; the backend
  validates the name like any other.
- **Mechanics (D5)**: a chat modal API with open and close, a host element, an
  entity menu item. The old system gets `AgentChatModal` and `useAgentChatModal`.

## Injection point

The backend renders the context into a text and passes it as a per-run option
to the agent type. The LangGraph prompt modifier merges it into the first system
message the model sees on that call. The checkpointed messages never contain it.

## Validation and errors

The router validates `context` before resolving credentials: kind from a fixed
set, a parseable entity reference up to 255 characters, a search term up to 500,
at most 10 filter keys of 50 characters with at most 20 values of 100. Invalid
input returns 400. Reading the entity uses the caller's credentials with a 3 s
limit. A missing entity, denied read, timeout or error yields a text saying the
entity could not be read and the run continues. The text is capped at 2000
characters, shows only an allowlist of entity fields and the annotation keys
configured in `contextAnnotations`, and marks entity text as untrusted data.

## Risks

After "Open in Assistant" the context is gone; keeping it needs stored session
context. Entity text can carry prompt injection; it is delimited, bounded and
limited to non-secret fields.
