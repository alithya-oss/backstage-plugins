## Context

Approved decisions are in `.agents/tasks/aws-genai-composer-model-selector/decisions.md`.

## Decisions

- **D1**: the selector is read-only. The agent comes from the route and there is no endpoint to switch models.
- **D2**: `Composer` owns the selector and receives `model` and `agentName` from `useAssistantChat`, so the page and the modal share one mount.
- **D3**: the Agent field moves into the selector popover.
- **D4**: the modal header keeps a compact status chip.
- Under 480 px the button shows only the icon and chevron; the full name stays in the accessible label.

## Risks

Long model IDs are truncated in the button and shown in full in the popover and the accessible label.
