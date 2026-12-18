# Model selector in the composer (options for approval)

Task: "move the model selector to the prompt component like gemini".

## Facts verified in code (workspaces/aws/plugins/aws-genai)

- The Assistant page left column (`HistorySidebar.tsx`) has a read-only "Agent" TextField and `ModelSelector.tsx`: a "Model" field whose button opens a popover with `ModelStatusCard` (provider, model ID, region or base URL, health, opt-in "Check connection").
- `Composer.tsx` bottom bar: left group = "+" (tools popover) and "n of m tools" chip; right group = Send/Cancel. The right group is where the selector goes, left of Send.
- `ChatModal.tsx` reuses `Composer` and has a collapsible `<details>` "Model status" with `ModelStatusCard` in its body (not in the dialog title).
- Backend routes: `GET /v1/agents/:agent/model` and `POST /v1/agents/:agent/model/check`. There is no endpoint listing agents or models. Agent and model are fixed by the route and config. No credentials or AWS profile names reach the browser.
- `useAssistantChat` already returns `model` (a `ModelStatusState`) and `composerProps`.

## Layout mock (all options)

```
┌───────────────────────────────────────────────────────┐
│ Type a message                                        │
│                                                       │
│ [+] [🛠 3 of 5 tools]          [claude-3-5-sonnet ▾] [➤]│
└───────────────────────────────────────────────────────┘
        click ▾ opens a popover above the button:
        ┌──────────────────────────────┐
        │ [Connected]                  │
        │ Provider   Amazon Bedrock    │
        │ Model      anthropic.claude… │
        │ Region     eu-west-1         │
        │ [Check connection]           │
        └──────────────────────────────┘
```

Narrow screens: the model button shrinks with ellipsis (max-width, label truncates); under ~480px it becomes icon-only (chip icon + chevron) with the full name in aria-label. Popover: Escape closes, focus returns to the button (React Aria `Popover`, same as `ToolsPopover`).

## Decision 1: read-only or real switching?

**(a) Read-only selector (model name + status popover).**

```
[claude-3-5-sonnet ▾]  -> popover: status + Check connection
```

Frontend only. No new endpoint, no config, no new security surface. Shows what the agent runs on, as today, but where Gemini puts it.

**(b) Switch between configured agents** (each agent has its own model) via a new `GET /v1/agents` endpoint.

```
[claude-3-5-sonnet ▾] -> list: ● Platform assistant  claude…   ○ Docs assistant  gpt-4o
```

New backend endpoint, route change, and a new chat on switch (conversations are per agent). Security: the endpoint must return only agents the caller may use (apply the same authorization as `/v1/chat`) and only name and model ID, never credentials or profile names. The chat route already takes the agent from the URL, so the backend must keep checking it per request. Most deployments configure one agent, so the list has one entry.

**(c) Per-agent allowed model list in config with per-request override.**

```
[claude-3-5-sonnet ▾] -> list of allowed models; chosen one sent with each message
```

Needs a `config.d.ts` change, `app-config.yaml`, a request field on `/v1/chat`, backend validation against the allow-list (reject others with 400), and agent graph rebuild per model, memory/session implications, and cost/health per model. Largest change, and the browser would send model identifiers that the backend must never trust without that check.

**Recommendation: (a).** It is what was asked ("move") and has no security cost. (b) and (c) are separate features; the popover is built so a list could be added later.

## Decision 2: where does "Agent" go?

1. Stay in the left column (recommended). The agent is part of the route and conversation scope (history is per agent), so it belongs with the history filters. Only "Model" is removed.
2. Move into the selector popover.
3. Both.
   **Recommendation: 1.** With (a), the popover would otherwise show an agent name that cannot be changed, and the left column would lose its context label.

## Decision 3: chat modal header

1. Selector only in the composer; remove the `<details>` "Model status" block (recommended). One place, same as the page, nothing duplicated.
2. Keep a status chip in the modal header as well (duplicate; the health badge would be visible without a click).
   **Recommendation: 1.** The popover already shows the health badge; the selector button can carry a small status dot if wanted, which is not planned unless you ask.

## Please answer

1: a / b / c? 2: 1 / 2 / 3? 3: 1 / 2? ("ok" accepts all recommendations: 1a, 2-1, 3-1.)

---

## User decisions (recorded)

1 = (a) read-only selector in the composer. 2 = Agent field moves into the selector popover; both Agent and Model fields leave the left column. 3 = chat modal gets the selector in the composer AND keeps a compact status chip in the modal header. Final design: see `decisions.md`.
