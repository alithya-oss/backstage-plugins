# Assistant page

The Assistant page is the plugin's chat page. It is built with
[Assistant UI](https://www.assistant-ui.com/) and adds a conversation history and a
composer to switch the agent's tools and search indexes on or off for the next
run, to see which model the agent uses, and to manage past conversations.

![The Assistant page answering a catalog question, with its sources](images/assistant-page.png)

The historical chat page at `/aws-genai/:agentName` is deprecated. See
[Moving from the deprecated chat page](#moving-from-the-deprecated-chat-page). The
deprecated `AgentChatPage` export of the old frontend system already renders the
Assistant page, so it needs the `:agentName` route parameter.

## Route and navigation

The page is mounted per agent at `/aws-genai-assistant/:agentName`. Override the
path in `app-config.yaml` if you prefer another one:

```yaml
app:
  extensions:
    - page:aws-genai/assistant:
        config:
          path: /assistant/:agentName
```

The plugin contributes no sidebar entry, because the route needs an agent name.
Add one in your app's sidebar:

```tsx
<SidebarItem
  icon={AssistantIcon}
  to="aws-genai-assistant/general"
  text="Assistant"
/>
```

## Moving from the deprecated chat page

The historical chat page at `/aws-genai/:agentName` still works, and shows a
notice that it is deprecated, with a link to the Assistant page of the same agent.
It will be removed in a future release.

![The deprecated chat page with its notice](images/deprecated-chat-page.png)

To move to the Assistant page:

1. Point your sidebar entry at `aws-genai-assistant/<agent>` instead of
   `aws-genai/<agent>`, as shown above.
2. Update links and bookmarks that open `/aws-genai/<agent>`.
3. Switch the historical page off, so it is no longer reachable:

   ```yaml
   app:
     extensions:
       - page:aws-genai: false
   ```

The agent configuration, the backend and the stored conversations are shared, so
no backend or configuration change is needed. The `genai.chat.showInformation`
setting only affects the historical page.

## Layout

The page follows the Software Catalog page and fills the content area of Backstage,
in the light and the dark theme. A header shows the agent's name with a primary
**New chat** button. Below it, a filter column on the left and a white card with the
conversation on the right.

### Filter column

The column has no card. It holds a **Search** field with a clear button, a **Show** select
(**All** or **Pinned**) and the conversations. The search matches conversation
titles. Conversations are grouped as **PINNED**, **TODAY**, **YESTERDAY**,
**PREVIOUS 7 DAYS** and **EARLIER**, and the group names follow your local
calendar. Each group is a grey box with its number of conversations on the header
and one white row per conversation, truncated with an ellipsis; the open one is
highlighted. The menu on each row offers **Rename**, **Pin** or **Unpin**, and
**Delete**. Deleting asks for confirmation and is permanent: the conversation and
its messages are removed and cannot be resumed. Deleting the conversation you are
viewing starts a new chat. Conversations belong to the signed-in user.

Under 900 px the column is hidden and a **Conversations** button above the card
opens it as a drawer. Choosing a conversation closes the drawer.

### Conversation

The card header shows the title of the open conversation, or **New chat**. The
conversation is a centered column. Your messages are right-aligned pills; the
assistant's answers are not in a bubble but run the width of the column as
formatted markdown (headings, tables, code). A round button above the composer
scrolls back down when you have scrolled up.

Answers render as GitHub-flavoured markdown: headings, lists, tables, links,
inline code and fenced code blocks, with syntax colouring (light and dark) and a copy
button on each code block. Once an
answer is complete, a row of icon buttons under it offers **Copy** (the raw
markdown to the clipboard) and **Download** (a `.md` file named from the
conversation title and the time, such as `release-notes-draft-2026-12-07-0512.md`).
The row is not shown while the answer streams. **Download conversation**, next
to the title, saves every message as one file with `## You` and `## Assistant`
sections. The [chat modal](chat-modal.md) shows the same answers with Copy and
Download but has no conversation header, so it has no Download conversation. Ask for markdown in the agent `prompt`, as in the default prompt in
`app-config.yaml`; the agent passes the prompt to the model unchanged.

### Editing and regenerating

A pencil under your message, **Edit**, opens it for editing in place; sending
it starts a new version of the conversation from that message. **Regenerate**,
in the row under an answer, asks for a new answer to the same message. Each
version sits next to the one it replaces: a **‹ 2 / 3 ›** picker under the
message switches between them, and the conversation shows the version you
picked, with what followed it. The page reopens a conversation on the version
you left it on. The agent continues from the point you edited, so it does not
remember the replaced messages.

Editing or regenerating while tool calls wait for approval denies them. Edit and
Regenerate are hidden on messages the agent can no longer start from, such as
older messages after a backend restart with in-memory agent memory (see
[Branches](langgraph-agent.md#branches)), and on a message whose answer failed
before it was stored. The conversation title stays the one taken from the
first message; deleting a conversation deletes every version.

Pressing the Up arrow in an empty composer opens your last message for editing,
with the cursor in it, when Edit is offered for it and no answer is streaming.

### Streaming, reasoning and tools

Answers stream in as they are written. Reasoning, text and tool calls appear in
the order the agent produced them, so a tool call made between two paragraphs
shows between them.

When the agent has [reasoning](langgraph-agent.md#reasoning) turned on, a
**Thinking…** block opens above the answer while the model reasons and folds
into **Thoughts** once the answer text starts. Open it again at any time. The
reasoning is kept with the conversation, up to `genai.chat.maxReasoningChars`
characters per answer (16000 by default).

Each tool call is a card with the tool's display title from the tool catalogue
and its state: **Running**, **Failed** or **Done**. The arguments and the result
are collapsed and expand on their own. A result longer than
`genai.chat.maxToolOutputBytes` (64 KiB by default) is cut and marked
`[output truncated]` in the card and in the stored conversation; the model still
receives the whole result.

A call that needs approval shows **Awaiting approval** with its arguments open
and **Approve** and **Deny**. The run waits, and **Cancel** stays available.
When every pending call has an answer, the run continues and the approved calls
run. **Cancel** while a run waits denies every pending call. A
request that ran out shows **Expired**, and one whose conversation can no longer
be resumed, after a restart for example, shows **Can no longer be approved**.
The composer takes no new message while a run waits. See
[Approving tool calls](actions-and-tools.md#approving-tool-calls) for the
configuration.

Under the answer, a **Sources** list names the pages and entities the tools
found: numbered, deduplicated and linked. See
[Sources](actions-and-tools.md#sources). The results of catalog and TechDocs
tools show as lists of links instead of raw JSON, and plugins can add displays
for their own tools. See [Tool displays](actions-and-tools.md#tool-displays).
**Cancel** stops the run and keeps what had arrived, marked **Stopped**. The
conversation reads the same after a reload. An answer whose connection closed
before the agent said it was finished, for example behind a proxy that cut the
stream, is marked **Interrupted**. The backend sends a keep-alive comment every
15 seconds, so a model that thinks for a long time does not trip an idle timeout.

A conversation runs one answer at a time. A second run sent to the same
conversation while one is in flight, from another tab for example, is refused
with `409 Conflict`.

```yaml
genai:
  chat:
    maxToolOutputBytes: 65536 # (Optional) Longest tool result streamed and stored, in bytes
    maxReasoningChars: 16000 # (Optional) Most reasoning characters stored per answer
```

### Suggestions

An empty conversation shows the agent's `suggestions` under the greeting.
Choosing one sends it. After each answer the page can offer up to three
follow-ups under it, which also send on a click.

```yaml
genai:
  agents:
    general:
      suggestions: # (Optional) at most 6, each at most 200 characters
        - 'What can you help me with?'
        - 'Find the docs for my service'
      followUps:
        enabled: true # (Optional) default false
        model: ... # (Optional) another model of the agent's provider
```

Suggestions cost nothing. Follow-ups cost one short extra model call per answer,
made after the answer is complete, so it never delays the answer. The call is
dropped if it takes longer than 5 seconds, and a failure is logged at `debug` and
shows nothing. Only the [LangGraph agent](langgraph-agent.md) type makes the
call, and an answer that paused for approval gets none. Follow-ups are sent only
to a frontend that asks for them, so an older frontend is unaffected. Deploy the
backend first.

### Composer

The composer floats at the bottom of the conversation with the input, a **+**
button and a chip (for example `3 of 4 tools`) that both open the tools popover,
the model selector, and a round **Send** button with an up arrow. While an answer
streams, Send is replaced by a round red **Stop** button. The composer is about
four characters narrower than the conversation on each side and translucent, so
the conversation scrolling under it stays visible, blurred. A line under it
reminds you that the assistant can make mistakes and acts only through the tools
you enable.

- **Tools.** The popover lists the actions discovered from the actions registry,
  grouped by the plugin that registered them (for example `catalog`), with peer
  agents in an **Agents** group. Each tool shows its registry ID, title,
  description and attributes (read-only, destructive, idempotent). Each group expands, shows
  how many tools it holds and how many are enabled (`3 tools · 2 of 3 enabled`),
  and each tool has its own switch. Destructive tools, which only appear when the
  adopter opted in, start switched off. A switch limits the next run only; it never
  grants an action the agent's `tools` filter does not already grant. The same popover
  lists the **search indexes** with their switches.
- **Model.** The model selector, to the left of Send, shows the model ID with a
  chevron (only the icon under 480 px; the full name stays in its accessible
  label). It is read-only: the agent comes from the page's route, so the model
  cannot be switched. Its popover opens upward, closes on Escape and shows the
  agent name, the
  provider, the model ID, the region (Bedrock) or base URL (OpenAI, Ollama) and a
  badge. On load the badge reads _Configured_: it reflects the configuration and
  no call is made. **Check connection** asks the backend to probe the model
  service and turns the badge into _Connected_ or _Unreachable_. The probe runs
  only when you press the button, times out after 5 seconds and its result is
  cached for 30 seconds. Bedrock is never probed, because that would cost tokens,
  so it stays _Configured_. API keys, AWS profile names and credentials are never
  sent to the browser, and the base URL is shown without user information or
  query string.

The page has no microphone or attachment controls, because the backend does not
support them.

## Search indexes

Backstage cannot list the indexes a search backend has collators for, so the
indexes offered in the tools popover are declared in configuration:

```yaml
genai:
  search:
    indexes:
      - type: software-catalog
        title: Software Catalog
        actions:
          - search-catalog
      - type: techdocs
        title: TechDocs
        actions:
          - search-techdocs
          - read-techdocs
```

`type` is required. `title` defaults to the type, and `actions` lists the
registry actions that read the index. When the block is unset, the page offers
the two indexes covered by the built-in search actions: `software-catalog` and
`techdocs`. Switching an index off removes the actions that read it from the next
run. An agent can never reach an action its `genai.agents.<name>.tools` filter does
not grant.

## Opening a conversation from a link

The page reads an optional `?session=<id>` query parameter once on load and opens
that conversation, if it belongs to the user. The [chat modal](chat-modal.md) uses
it for **Open in Assistant**. Without the parameter the page behaves as before.

## Chat modal

The same conversation is available in a dialog on the Search page, the catalog
and entity pages. See [Chat modal](chat-modal.md).

## Deployment order

Every change is additive, but the order matters. Deploy the backend first:

1. `@alithya-oss/backstage-plugins-aws-genai-common`, then
   `@alithya-oss/backstage-plugins-aws-genai-backend`.
2. `@alithya-oss/backstage-plugins-aws-genai` and the application that mounts the
   page.

An older frontend keeps working against a newer backend, because it sends none of
the new request fields and receives none of the new events. A newer frontend
against an older backend asks for endpoints that do not exist. No configuration is
required: without `genai.search.indexes` the two core indexes are offered, and
without `enabledActions` a run reaches everything the agent's tool filter already allowed.

Reasoning, tool results and the end-of-run marker are only sent to a client that
asks for them, so an older frontend sees the events it always saw. A newer
frontend against an older backend gets no end-of-run marker and marks every
answer as interrupted: deploy the backend first. Approval requests are sent only
to a frontend that asks for them. An older frontend never sees one, and a tool
that needs approval is refused for it.

## Not included

Conversations are not exported; a future export would cover the version shown.
