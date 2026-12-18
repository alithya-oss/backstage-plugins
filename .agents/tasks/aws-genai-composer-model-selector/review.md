# Review: model selector in the composer

Verdict: APPROVED. No blockers.

Evidence (diff origin/main...HEAD, commit ba25c05; coder's recorded results in the commit message: tsc, lint, prettier, 66 aws-genai tests pass, api reports unchanged, openspec validate strict ok).

- Selector placement: `Composer.tsx` renders `ModelSelector` first in the right-hand group, before Send/Cancel. Both the Assistant page and the chat modal use `Composer` with `composerProps` (`useAssistantChat.ts` adds `model`, `agentName`), so both get it.
- Left column: `HistorySidebar.tsx` no longer renders the Agent field or the Model field. `AssistantPage.tsx` stops passing the props. The sidebar test asserts both are absent.
- Modal: the `<details>` "Model status" block is gone. The header holds one read-only `ModelStatusChip`, as decision 3 says. The status card is only in the popover, so there is no duplicate status.
- Accessibility: the button has `aria-label` "Model: <id>. Agent: <name>" ("Model" when unknown). The popover is the same React Aria Popover used by ToolsPopover. A test covers Escape closing it and focus returning to the button.
- Secrets: no backend, API or common change. The popover renders only the existing `ModelStatusCard` fields. There is no override, so there is nothing to validate on the backend.
- Tests, README, docs, changeset and OpenSpec change are present. The new file has the Apache header.

Non-blocking observations (not findings): at 480px or less only the chevron remains, with no model icon as the design text mentions. There is no explicit "selector appears once" assertion in AssistantPage.test, but the HistorySidebar test covers it indirectly.
