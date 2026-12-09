## Context

The historical chat page is the new frontend system page `page:aws-genai`,
mounted at `/aws-genai/:agentName` and rendered by `AgentPageContent` in
`components/AgentPage/AgentPage.tsx`. The Assistant page is bound to
`assistantRouteRef`, which the chat modal already resolves with `useRouteRef` to
build its **Open in Assistant** link. The old frontend system's `AgentChatPage`
export is already marked `@deprecated` and renders the Assistant page, so it needs
no change.

## Goals / Non-Goals

**Goals:**

- Tell users of the historical page that it is deprecated and take them to the
  Assistant page of the same agent in one click.

**Non-Goals:**

- Removing the historical page, its route or its components.
- Redirecting automatically, which would break bookmarks and adopters who rely on
  the page.

## Decisions

**A Backstage UI `Alert` above the conversation.** `AgentPageContent` renders an
`Alert` with the `warning` status, a title that says the page is deprecated and a
link to the Assistant page. It sits above the chat history and scrolls with
nothing, so it never hides messages. Alternative: a dismissible snackbar through
the alert API, which users close and forget.

**The link comes from `assistantRouteRef`.** `useRouteRef(assistantRouteRef)`
returns the Assistant page path when the app mounts it, and nothing otherwise.
Without a path the notice still shows, without the link. Alternative: a hard-coded
`/aws-genai-assistant/` path, which breaks when an adopter overrides the route.

## Risks / Trade-offs

- [Adopters' tests that snapshot the historical page see a new element] → the
  changeset says so.
