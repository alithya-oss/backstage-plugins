# Chat modal for search, catalog and entity pages (pass 2)

The change adds a FAB-launched chat modal on search, catalog index and entity pages, with a removable page-context chip and a hand-off to the Assistant page. The backend validates `context`, resolves it with the user's own catalog credentials, and passes it to the agent as a per-run `runContext`. The langgraph module injects it in the prompt function only, so turns, titles and checkpoints never see it. Watch for: existing Assistant page test files are still modified (confirmed).

**Verdict**: NEEDS_CHANGES

## Constraint check

- Credentials/profile names in browser: no match in modal code or `ChatModalApi`; frontend config only carries `enabled`, `agent`, `surfaces`, `routes`. OK.
- Permissions: the catalog is called with the caller's credentials; unreadable entities yield "could not be read". Annotations are exposed only if listed in `genai.chatModal.contextAnnotations`. OK.
- Context not stored: `recordTurns` gets the raw message, `runContext` is injected after trimming and is not in state. The langgraph test asserts the checkpoint lacks the context. OK.
- Prior finding on `</entity>` escape: fixed (`chatContext.ts` line 155, tested). Prior finding on `AssistantPage.test.tsx`: fixed, file is now identical to origin/main and the session test lives in `AssistantPage.session.test.tsx`.
- Assistant page tests unmodified: NOT met. `AssistantPage/useAssistantThread.test.tsx` (existing file) gains a `context` option and a new test, and `AssistantPage/__testUtils__/renderPage.tsx` (shared helper of the Assistant page tests) gains a parameter. The edits are additive, but the same standard was applied to `AssistantPage.test.tsx` in pass 1. (confirmed)
- Changesets: five, one per changed published package (backend, common, aws-genai, langgraph, node). OK.
- OpenSpec: `openspec/changes/add-aws-genai-chat-modal` present, not under `archive`. OK.
- Config files: no `app-config.local.yaml`, ESLint, Prettier or tsconfig changes. OK.
- langgraph edits limited to `modifier.ts`, `LangGraphReactAgentType.ts` and their tests. OK.

## Issues (3)

1. **Assistant page test files modified** — move the new `context` forwarding test out of `useAssistantThread.test.tsx` into a new file (for example `useAssistantThread.context.test.tsx`) and restore that file to origin/main, including the import and `setup` option edits.
2. **Shared test helper modified** — restore `__testUtils__/renderPage.tsx` to origin/main and have `AssistantPage.session.test.tsx` render with its own router setup (or a new helper file) for the `?session=` URL.
3. **Stale verification evidence** — FEAT-003 findings record four aws-genai suites timing out in the combined run and predate commit 9b8c07cd. After the test moves, run `plugins/aws-genai/src` and `plugins/aws-genai-backend/src/service` serially and record the result.
