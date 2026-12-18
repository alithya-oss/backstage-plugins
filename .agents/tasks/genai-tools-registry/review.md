# Review: genai-tools-registry

Verdict: APPROVED. No blockers.

Evidence (read from the diff and the commit message; suites not rerun):

- Decisions 1-4 hold in `tools/actionFilter.ts`. Exclude wins over include. Destructive and `aws-genai` actions are hidden by default. An include match or `attributes.destructive` opts them in. Legacy `actions` names map to a unique registry ID with a once-per-message deprecation warning. Unmatched or ambiguous names are skipped, and `tools` wins over `actions` with a warning.
- Backend tests with a mocked registry: `actionFilter.test.ts`, `Agent.test.ts`, `config.test.ts`. The commit records 154 passing tests, type-check and lint ok. SessionsStore (needs Docker) and LangGraphReactAgentType fail for environment reasons and the commit says they fail the same without the change.
- UI: tools are grouped by `pluginId` with the real ID, title, description and attribute labels. Peer agents stay in their own group. Per-chat switches are kept. Destructive tools start off via the `switchedOn` state. `ToolGroups.test.tsx` covers this.
- `config.d.ts` covers `tools` (object or list) and the deprecated `actions`. Docs, READMEs, `app-config.yaml` and the OpenSpec change (not archived) are updated. `mkdocs.yml` and `app-config.local.yaml` are untouched. There are four changesets, one per changed package, and the backend one has migration notes. API reports changed only for node and common. The commit has the Signed-off-by and Co-authored-by trailers.

Non-blocking observation: when the tools request fails, the UI sends no `enabledActions`, so any destructive tool the adopter opted in is granted for that run. This only happens after explicit opt-in, so it is not filed.
