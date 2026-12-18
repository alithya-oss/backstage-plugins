# Review: Gemini-style layout for the AWS GenAI Assistant page

Verdict: APPROVED. No blockers.

Evidence (diff 3f33f90e...HEAD, one signed-off commit a2f9fdde; coder results read from the commit message, suites not re-run: tsc clean, lint 0 errors, prettier OK, 51 tests passed):

- Decisions 1A-6A match the code. Tools and indexes sit in the composer "+" popover with a chip. The read-only model selector holds ModelStatusCard and Check connection. Mic and attachments are omitted. SidePanel and its test are deleted. `AgentPageImpl` now renders `AssistantPageContent`, and the legacy and NFS routes both declare `:agentName`.
- The sidebar (`HistorySidebar.tsx`, `ConversationHistory.tsx`) has the title, search, collapse toggle with `aria-expanded`, New chat, an All/Pinned section, recency groups, single-line truncated rows, `aria-current` on the active row, a per-row menu (Rename, Pin/Unpin, Delete with confirm), and an avatar and name footer with a "Signed in" fallback.
- The settings gear is omitted. The user approved that assumption in design.md, so it is not a blocker.
- The thread has a 768px column, user pills, bubble-less markdown, a `ThreadPrimitive.ScrollToBottom` button (hidden when disabled), a kebab menu at the top right, and a floating composer with a product-specific disclaimer. Only `--bui-*` tokens and `@backstage/ui` primitives are used. Enabled tools and indexes are still computed once in `AssistantPageContent`, so what is sent with a run is unchanged.
- Tests: HistorySidebar tests cover collapse, active conversation, search, actions, errors and the narrow viewport. AssistantPage and AgentPage tests cover the scroll control and the legacy export. The scroll-to-bottom test only checks the at-bottom (disabled) state, because jsdom has no layout. design.md allows this.
- OpenSpec change updated (proposal, design, tasks, spec delta, decisions L1-L6) and not archived. Changeset, docs and README are present. `mkdocs.yml`, lint, prettier and TypeScript configs and `report.api.md` are untouched. The public API did not change. New files have Apache headers.

Non-blocking notes: the NFS `agentChatPage` extension at `/aws-genai/:agentName` still renders the old `AgentPageContent`. Decision 6 only covered the legacy export, and `/aws-genai-assistant/:agentName` has the new layout. The layout was not checked in a browser, as the coder stated.
