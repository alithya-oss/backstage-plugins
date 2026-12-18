# Decisions and technical design: model selector in the composer

Base: worktree at 707a9a63. Package: `@alithya-oss/backstage-plugins-aws-genai` (`workspaces/aws/plugins/aws-genai`). Stack is unchanged and locked: React, `@backstage/ui` (Button, DialogTrigger, Popover, Badge, Text), `@remixicon/react`, CSS modules with `--bui-*` tokens, `@assistant-ui/react`.

## Approved decisions

1. **Read-only selector (option a).** The composer shows the current model name with a chevron. Click opens a popover with the agent and the model status (`ModelStatusCard`, including the opt-in "Check connection"). No switching, no new backend endpoint, no config change.
2. **Agent field moves into the selector popover.** The left column of the Assistant page loses both the "Agent" and the "Model" fields.
3. **Chat modal:** selector in the composer, and a compact status chip stays in the modal header.

Assumptions: the page header already shows the agent name as its title (`pageTitle ?? agentName`), so removing the Agent field loses no information. The modal toolbar line "Agent: {agentName}" stays as is (not part of the request).

## Overview

`Composer` becomes responsible for the model selector. It receives the model status and agent name through its props, so both call sites (Assistant page, chat modal) get the selector without changing their JSX. `useAssistantChat` already holds `agentName` and `model`; it adds them to `composerProps`. No backend, API client, common package or config change.

## Files to change (all under `src/components/`)

- `AssistantPage/Composer.tsx`: change `ComposerProps` to `ComposerToolsProps & { model: ModelStatusState; agentName: string }`. Destructure `model` and `agentName` and pass only the tool props to the two `ToolsPopover`s. Render `<ModelSelector model agentName />` as the first item of the right-hand `.group`, before Send/Cancel. It stays visible while a run is in flight (status can still be read).
- `AssistantPage/ModelSelector.tsx`: rewrite as the composer button. `DialogTrigger` + `Button size="small" variant="secondary" iconEnd={<RiArrowDownSLine />}`, label `model.status?.modelId ?? 'Model'`, `aria-label="Model: <id>. Agent: <name>"` (plain `Model` when unknown). `Popover placement="top end" aria-label="Model status" hideArrow` (opens upward, right-aligned to the button, as the tools popover opens upward from the left). Popover body: an "Agent" row (label + `agentName`) above `<ModelStatusCard model={model} />`. React Aria gives Escape-to-close, focus trap and focus restore, matching `ToolsPopover`. Drop the field wrapper and the `Text "Model"` label. Add `ModelStatusChip` (below).
- `AssistantPage/ModelStatusChip.tsx` (new, with Apache header, current year): read-only `Badge` with the status label from the same map as `ModelStatusCard` (Configured, Connected, Unreachable, Unknown); returns `null` while loading or when the status is unavailable. Export the label map from `ModelStatusCard.tsx` instead of duplicating it.
- `AssistantPage/Composer.module.css`: add `.modelButton` (`max-width: 12rem; min-width: 0`, label truncated with ellipsis) and `.modelPanel` (move from `HistorySidebar.module.css`, width capped with `max-width: min(22rem, 90vw)`). At `max-width: 480px` hide the label text and keep icon plus chevron (the full name stays in `aria-label`); the bar already wraps via `min-width: 0` on `.group`. Tokens only, so light and dark themes follow.
- `AssistantPage/HistorySidebar.tsx` and `.module.css`: remove the Agent `TextField`, `<ModelSelector>`, the `model` prop, the `agentName` prop if nothing else uses it, and the unused `.field`/`.modelButton`/`.modelPanel` rules. Update `AssistantPage.tsx` to stop passing those props.
- `AssistantPage/useAssistantChat.ts`: add `model` and `agentName` to `composerProps`.
- `ChatModal/ChatModal.tsx` and `.module.css`: remove the `<details>` "Model status" block and its `.model`/`.modelSummary` rules (and the `ModelStatusCard` import). Render the header as `<DialogHeader>` with the title text and `<ModelStatusChip model={chat.model} />` side by side (flex, gap `--bui-space-2`).
- `README.md` (plugin, lines ~117-122): replace "read-only Agent and Model fields" with a description of the selector in the composer (agent and model status in its popover) and note that the modal shows a status chip in its header.
- `workspaces/aws/.changeset/<name>.md`: patch for `@alithya-oss/backstage-plugins-aws-genai`, one line for adopters: "The model selector moved from the Assistant page's filter column into the prompt box, next to Send. The chat modal gets the same selector."
- `report.api.md`: no change expected (components are internal); run `yarn build:api-reports` to confirm.

Not changed: backend, `aws-genai-common`, `AgentApiClient`, `config.d.ts`, `app-config.yaml`.

## Error handling

All failure states already live in `useModelStatus` and `ModelStatusCard`; the selector adds none.

- Status request fails (recoverable): the button shows "Model"; the popover shows `ModelStatusCard`'s "The model status is unavailable." with "Retry model status". The chip renders nothing. No log (matches the existing hook).
- Connection check fails (recoverable): `ModelStatusCard` shows "The connection check failed."; the previous status stays. Check runs only on button press; never on open.
- Loading: button label "Model", popover shows "Loading model…".
  The popover renders no secrets because the API returns only provider, model ID, region or base URL, health and message.

## Input validation

No external input is added. The agent name comes from the route and is rendered as text by React (escaped). The `aria-label` is built from server-supplied strings and set as an attribute, not HTML.

## Invariants and ownership

- Credentials and profile names never reach the browser: owned by the backend (`getModelStatus` response shape); the UI renders what it receives.
- Only one model status surface per page: owned by `Composer` (single mount), so the modal and page cannot diverge. The modal's header chip is read-only and derived from the same `model` state, so there is one fetch per chat hook instance.

## Edge cases

- Long model IDs (e.g. `anthropic.claude-3-5-sonnet-20241022-v2:0`): truncated with ellipsis in the button, full text in the popover and `aria-label`.
- Narrow screen (page and 100vw modal): label hidden under 480px; popover width capped to the viewport.
- Run in flight: selector stays enabled; Cancel replaces only Send.
- Page with the filter column collapsed or narrow: unaffected, as it no longer holds the fields.
- Chip while status is "unknown": shows "Unknown".

## Tests

Per repo rules: few thorough tests, RTL `screen` with `findBy*`, no added test IDs.

- `Composer.test.tsx` (extend): renders the "Model: llama3 ..." button in the bar, popover opens on click and shows Agent and provider rows; "Check connection" calls `checkModel` once and shows "Connected"; Escape closes the popover and focus returns to the button; unavailable status shows Retry; button still present while a run is in flight.
- `HistorySidebar.test.tsx`: replace the model-status assertions (line ~193-211) with assertions that no "Agent" or "Model" fields exist.
- `ChatModal.test.tsx` (extend): header chip shows "Configured"; the selector button is in the dialog composer; the old "Model status" summary is gone.
- `AssistantPage.test.tsx`: check the selector appears once on the page (adjust any existing model queries).
- `ModelStatusChip` is covered through the modal test (renders nothing when loading/failing can be a short unit test in the same file).
  Unit-level only; no integration or backend tests needed. Run per workspace: `yarn test <paths>`, `yarn tsc:full`, `yarn lint --fix`, `yarn prettier --write`, `yarn build:api-reports`.

## Out of scope

Switching agents or models, new endpoints, config changes, status dot on the selector button, moving the tools chip.
