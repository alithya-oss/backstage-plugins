## 1. Backend (FEAT-001)

- [ ] 1.1 Common types: `kind` on tool descriptor, `pinned` on summary, `AgentModelStatus`.
- [ ] 1.2 Node: optional `describeModel` and `checkModel` on `AgentType`.
- [ ] 1.3 LangGraph: implement both, secrets never exposed, Bedrock makes no call, with tests.
- [ ] 1.4 Migration `20260901_conversation_pinned.js` and store methods (rename, pin, delete, pinned-first order) with tests.
- [ ] 1.5 `Agent.listTools` returns peer agents with kind `agent`; tests.
- [ ] 1.6 Service methods (model status, cached check, rename, pin, delete).
- [ ] 1.7 Routes and route tests.
- [ ] 1.8 Verify: package tests, `yarn tsc`, `yarn lint`, prettier.

## 2. Frontend, docs, release (FEAT-002)

- [ ] 2.1 API client and mocks: model status, check, rename, pin, delete.
- [ ] 2.2 Panel: New chat, STATUS and HISTORY tabs, model card, grouped tools, grouped history with row menu.
- [ ] 2.3 Page wiring and refetch after mutations; deleting the active chat starts a new one.
- [ ] 2.4 RTL tests.
- [ ] 2.5 Docs (`assistant-page.md`, `langgraph-agent.md`), plugin READMEs.
- [ ] 2.6 Changesets for the five packages, `yarn build:api-reports`, tsc, lint.
