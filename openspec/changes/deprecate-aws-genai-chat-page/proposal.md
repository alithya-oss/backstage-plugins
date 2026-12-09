## Why

The `aws-genai` plugin ships two chat pages: the historical chat page at
`/aws-genai/:agentName` and the Assistant page at `/aws-genai-assistant/:agentName`.
Every feature added since the Assistant page landed (conversation history, tool
approval, sources, follow-ups, branching, the chat modal hand-off) exists only on
the Assistant page, and the old frontend system's `AgentChatPage` export already
renders it. Keeping the historical page without telling its users means they miss
these features and adopters keep wiring a page that will not evolve.

## What Changes

- The historical chat page is deprecated. It keeps its route and works as before,
  and shows a notice at its top that says so and links to the Assistant page for
  the same agent.
- The documentation presents the Assistant page as the chat page, marks the
  historical page as deprecated and explains how to move to the Assistant page.
- No route, configuration or API is removed. Removing the historical page is left
  to a later, breaking change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `aws-genai/assistant-page`: the historical chat page is deprecated and shows a
  notice linking to the Assistant page, instead of staying unchanged in appearance.

## Impact

- Code: `aws-genai/src/components/AgentPage/AgentPage.tsx` and its CSS module, and
  a test.
- Docs: `workspaces/aws/docs/genai/` and the plugin README.
- No change to the backend, configuration or public API reports. A `patch`
  changeset for `@alithya-oss/backstage-plugins-aws-genai`.
