# Chat modal

The chat modal is the Assistant conversation in a dialog that opens on top of
the Search page, the Software Catalog and any catalog entity page, so users can
ask a question without leaving the page. It knows where it was opened and can
hand the conversation over to the [Assistant page](assistant-page.md).

> **Replacing the historical chat page.** The page at `/aws-genai/:agentName` is
> deprecated. The chat modal covers short questions from any surface, and
> **Open in Assistant** continues a conversation in the
> [Assistant page](assistant-page.md). See
> [Migrating from the historical page](assistant-page.md#migrating-from-the-historical-page).

## Surfaces and trigger

![The chat modal opened over the catalog page, light theme](images/chat-modal-light.png)

![The chat modal opened over the catalog page, dark theme](images/chat-modal-dark.png)

The new frontend system mounts the modal for you. No code change is needed
when your app uses `app.packages: all` or installs the plugin as a feature.

| Page                              | Trigger                                                       |
| --------------------------------- | ------------------------------------------------------------- |
| `/search`                         | Round floating **Ask the assistant** button (sparkle icon)    |
| `/catalog`                        | Round floating **Ask the assistant** button (sparkle icon)    |
| `/catalog/:namespace/:kind/:name` | Floating button and an **Ask the assistant** entity menu item |

The trigger is icon-only; **Ask the assistant** is its accessible name, and the icon shows a spinner while a run is in flight. On other routes no floating button is rendered. The dialog traps focus, closes
on Escape, returns focus to the trigger and is full screen on narrow viewports.
Closing it while an answer streams does not stop the run.

## Context

The modal shows a removable chip above the composer with what the question is
about, and offers starter prompts that match it.

The composer has the same model selector as the
[Assistant page](assistant-page.md): it shows the model name next to the round Send button, and
its popover shows the agent, the model status and an opt-in **Check connection**.
The dialog header shows a read-only chip with the model status (for example
_Configured_).

| Surface | Context sent to the backend            |
| ------- | -------------------------------------- |
| entity  | the entity reference                   |
| search  | the search term and the active filters |
| catalog | the active catalog filters             |

The browser sends references only, never entity data. The backend validates
them, reads the entity with the **signed-in user's own credentials** (so
catalog permissions apply) and gives the agent a short, bounded text for that
one run. An entity the user cannot read, or that cannot be found in time, is
reported to the agent as unreadable and the run continues without it.

The context is not stored in the conversation turn, the conversation title or
the agent's saved history. Removing the chip makes the next request carry no
context.

By default the agent sees only the kind, name, title, description, owner,
type, lifecycle, system and tags of the entity. To also show chosen annotations,
list their keys:

```yaml
genai:
  chatModal:
    contextAnnotations:
      - backstage.io/source-location
```

No annotation outside this list is ever shown to the agent.

## Configuration

```yaml
genai:
  chatModal:
    enabled: true # false removes the button and the modal
    agent: general # default agent
    surfaces: # optional per-page agent
      search:
        agent: general
      catalog:
        agent: general
      entity:
        agent: general
    routes: # optional, replaces the default route patterns
      - /search
      - /catalog
      - /catalog/:namespace/:kind/:name
    contextAnnotations: []
```

In `routes`, a pattern that contains `:name` is an entity page, a pattern under
`/search` is the search page and any other pattern is the catalog. The configured
agent is checked like any agent name: an unknown agent is shown as a run error.
The modal does not let the user pick the agent.

## Open in Assistant

Once the backend has created the conversation, **Open in Assistant** appears in
the header. It opens the Assistant page with that conversation loaded
(`/aws-genai-assistant/<agent>?session=<id>`) and closes the modal. Modal
conversations are saved like any other and show in the Assistant page history.
The page context is not kept on the saved conversation, so follow-up questions
asked on the Assistant page have no context.

## Suggestions

The prompts above the composer depend on where the modal was opened. From the
catalog, a search or an entity page the modal keeps its own starters. Without a
context it shows the agent's `suggestions`, or the default starters when the
agent has none. After an answer the modal offers the agent's follow-ups like the
[Assistant page](assistant-page.md#suggestions).

## Sources and tool displays

The modal shows the same **Sources** list and tool displays as the Assistant
page. See [Sources](actions-and-tools.md#sources) and
[Tool displays](actions-and-tools.md#tool-displays).

## Old frontend system

Nothing is mounted automatically. Render the modal where you want it:

```tsx
import { useAgentChatModal } from '@alithya-oss/backstage-plugins-aws-genai';

const { open, modal } = useAgentChatModal({
  surface: 'entity',
  context: { kind: 'entity', entityRef },
});

<Button onClick={() => open()}>Ask the assistant</Button>;
{
  modal;
}
```

## Limits

- The modal has no history column. Use the Assistant page to rename, pin or
  delete conversations.
- The agent cannot be changed inside the modal.
- Deploy the backend first: an older backend ignores the context field, and
  sends no end-of-run marker, so answers would be marked interrupted.
- The modal shows reasoning, tool calls and stopped answers the same way as the
  [Assistant page](assistant-page.md#streaming-reasoning-and-tools), and asks for
  approval of a tool call with the same Approve and Deny card.
- The composer is the one of the Assistant page: the Send button turns into the
  red **Stop** button during a run, and the Up arrow in an empty composer edits
  your last message.
- Edit, Regenerate and the version picker work as on the
  [Assistant page](assistant-page.md#editing-and-regenerating).
