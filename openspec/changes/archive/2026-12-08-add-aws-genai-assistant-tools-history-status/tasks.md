## 1. Backend (FEAT-001)

- [x] 1.1 Common types: `kind` on tool descriptor, `pinned` on summary, `AgentModelStatus`.
- [x] 1.2 Node: optional `describeModel` and `checkModel` on `AgentType`.
- [x] 1.3 LangGraph: implement both, secrets never exposed, Bedrock makes no call, with tests.
- [x] 1.4 Migration `20260901_conversation_pinned.js` and store methods (rename, pin, delete, pinned-first order) with tests.
- [x] 1.5 `Agent.listTools` returns peer agents with kind `agent`; tests.
- [x] 1.6 Service methods (model status, cached check, rename, pin, delete).
- [x] 1.7 Routes and route tests.
- [x] 1.8 Verify: package tests, `yarn tsc`, `yarn lint`, prettier.

## 2. Frontend, docs, release (FEAT-002)

- [x] 2.1 API client and mocks: model status, check, rename, pin, delete.
- [x] 2.2 Panel: New chat, STATUS and HISTORY tabs, model card, grouped tools, grouped history with row menu.
- [x] 2.3 Page wiring and refetch after mutations; deleting the active chat starts a new one.
- [x] 2.4 RTL tests.
- [x] 2.5 Docs (`assistant-page.md`, `langgraph-agent.md`), plugin READMEs.
- [x] 2.6 Changesets for the five packages, `yarn build:api-reports`, tsc, lint.

## 3. Gemini-style layout (FEAT-003)

- [x] 3.1 Record decisions L1 to L6 (proposal, design, `.agents/tasks/aws-genai-gemini-layout/design.md`).
- [x] 3.2 History sidebar: search, All/Pinned filter, collapse, per-row menu, recency groups.
- [x] 3.3 Thread: centered column, user pills, bubble-less markdown, scroll-to-bottom.
- [x] 3.4 Composer: floating card, tools popover and chip, read-only model selector, disclaimer.
- [x] 3.5 Remove the Status/History panel; point `AgentChatPage` at the Assistant page.
- [x] 3.6 RTL tests, docs, README, changeset.

## 4. Tools from the actions registry (FEAT-004)

- [x] 4.1 Record decisions T1 to T4 (proposal, design, `.agents/tasks/genai-tools-registry/decisions.md`).
- [x] 4.2 Backend: `selectActions` filter, legacy mapping, config reading, `config.d.ts`, tests with a mocked registry.
- [x] 4.3 Common/node types: tool `id`, `pluginId`, `attributes`; `actionFilter` on `AgentConfig`; API reports.
- [x] 4.4 Frontend: tools grouped by source plugin with ID, attributes, destructive off by default; RTL test.
- [x] 4.5 Docs, READMEs, `app-config.yaml`, changesets with migration notes.

## 5. Catalog look (FEAT-004)

- [x] 5.1 Record decisions C1 to C5 (proposal, design).
- [x] 5.2 Page: Header with New chat, 270 px filter column plus card-less conversation, drawer under 900 px; remove rail, kebab menu and collapse key.
- [x] 5.3 Filter column: Agent and Model fields, search with clear button, Show select, grey uppercase groups with counts.
- [x] 5.4 Composer: model selector moved to the Model field, floating at the bottom of the centered column.
- [x] 5.5 Legacy `AgentPage` passes `title` to the content.
- [x] 5.6 RTL tests, docs, README, changeset.

## 6. Markdown answers (FEAT-005)

- [x] 6.1 Answers render as GFM (tables scroll, code blocks with a copy button); the agent already passes the configured prompt through.
- [x] 6.2 Copy and Download icon buttons under each completed answer, hidden while streaming; file named from the conversation title plus a timestamp.
- [x] 6.3 Download conversation in the title header (`## You` / `## Assistant` sections).
- [x] 6.4 RTL test, docs, README, changeset.
