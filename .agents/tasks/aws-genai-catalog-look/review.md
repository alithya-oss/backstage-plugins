# Review: AWS GenAI Assistant catalog look

Verdict: APPROVED. No blockers.

Evidence

- Page chrome: `Header` with agent title and a primary "New chat" button. The framework plugin header supplies the breadcrumb. The legacy `AgentPage` now passes `title` to the content, so there is one header (AssistantPage.tsx, AgentPage.tsx).
- Layout: grid with a 270px filter column and a fluid white card. The card has a header and a docked composer. Under 900px the column becomes a "Conversations" drawer that closes on select and on New chat.
- Filter column: read-only Agent and Model fields (the Model popover reuses `ModelStatusCard`), `SearchField` with its clear button, a Show select (All/Pinned), and grey uppercase groups with a right-aligned count, white rows and an `aria-current` highlight. This matches decisions.md. The count is on the group header, as approved.
- Tools popover logic: `ComposerToolsPopover`, `ToolGroups` and `useAgentCatalogs` are not in the diff. Composer only lost `ModelSelector` and the `model` prop. The tools state in the page is unchanged.
- Themes: the CSS uses only `--bui-*` tokens. The one hardcoded value is the drawer's `rgb(0 0 0 / 30%)` shadow, which works in both themes. The Composer's old shadow was removed.
- CSS classes: `.modelButton` and `.modelPanel` moved to HistorySidebar.module.css, and no stale references remain.
- Removed as approved: the collapse key, the rail and the kebab menu.
- Tests: the AssistantPage, HistorySidebar and Composer tests were updated. The coder recorded tsc, lint and 13 suites with 50 tests passing, and prettier run. Backend suites were not run, as they are unrelated.
- Docs: the changeset, `docs/genai/assistant-page.md`, the plugin README and the OpenSpec proposal, design, specs and tasks section 4 are all updated. `mkdocs.yml` and the ESLint, Prettier and TypeScript configs are untouched. The coder noted that the openspec CLI was not available, so the change is not validated by the tool. This is not a blocker.
- Changeset level: it stays `minor`, as in the existing changeset. decisions.md said patch, but the file is the earlier Gemini changeset, which is still unreleased, so keeping minor is consistent.
