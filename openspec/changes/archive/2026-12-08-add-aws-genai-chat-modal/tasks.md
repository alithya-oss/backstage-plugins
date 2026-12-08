## 1. Backend context pipeline (FEAT-001)

- [x] 1.1 Common: `ChatContext` and `ChatRequest.context`.
- [x] 1.2 Node and backend agent: optional run context option.
- [x] 1.3 LangGraph: merge the run context into the system message for one run, with tests.
- [x] 1.4 Backend: validation, entity resolution with caller credentials, `contextAnnotations`, router and service wiring, with tests.

## 2. Frontend (FEAT-002)

- [x] 2.1 Extract the shared chat hook; Assistant page reads `?session=`.
- [x] 2.2 Chat modal API, modal, host, context chip, starter prompts.
- [x] 2.3 Extensions: API, app root element, entity menu item; legacy `AgentChatModal` and `useAgentChatModal`.
- [x] 2.4 Config schema and tests.

## 3. Docs and release (FEAT-003)

- [x] 3.1 Dev app config, chat modal documentation, READMEs.
- [x] 3.2 OpenSpec change.
- [x] 3.3 Changesets for the five packages, `yarn build:api-reports`, tsc, lint, tests.
