# AWS GenAI Assistant: catalog look, approved decisions and approach

Request: "the assistant panel should look like the from the catalog". Frontend only, in
`workspaces/aws/plugins/aws-genai`. The user approved all recommendations in `questions.md`.

## Approved decisions

1. **Scope: B.** The whole page takes the catalog look. The conversation sits in a white card with its own
   header.
2. **History and left column.**
   - History groups are uppercase PINNED / TODAY / YESTERDAY / PREVIOUS 7 DAYS / EARLIER. Each group is a grey
     box with white rows.
   - Rows keep the per-row menu (rename, pin, delete) and the inline rename/delete forms. The selected row is
     highlighted.
   - The count of conversations in a group is shown on the group header, right-aligned.
   - Agent and Model are read-only labelled fields in the left column. The Model field replaces the
     composer's model button and opens the status popover with Check connection.
   - Tools stay in the composer popover, unchanged.
3. **Gemini layout.**
   - Remove the collapse rail and the `COLLAPSED_KEY` preference. Under 900px the column moves into a drawer
     opened by a "Conversations" button.
   - Remove the top-bar kebab menu. "New chat" moves to the header.
   - Keep the centered conversation (about 52rem) inside the card, the user pills and the bubble-less markdown.
   - Dock the composer at the bottom of the card, logic untouched.
   - Keep the scroll-to-bottom button and the disclaimer.
4. **Header.**
   - The framework plugin header is the breadcrumb row (plugin `title` and `icon`; no custom breadcrumb).
   - `Header` from `@backstage/ui` shows the agent name as title and a primary "+ New chat" button in
     `customActions`.
   - No support button.
   - The legacy `AgentPage` passes its `title` into `AssistantPageContent`, so there is a single header.

## Technology stack (locked)

React 18, `@backstage/ui` 0.20, CSS modules with `--bui-*` tokens inside `@layer components` (as today),
`@remixicon/react`, `@assistant-ui/react`. No new dependency: `@backstage/core-components`,
`@backstage/plugin-catalog-react` and MUI are not added.

## Reuse versus reproduce

| Piece                                | Choice                                                                                                                 |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Breadcrumb row with icon             | Reuse the framework plugin header. Nothing to build.                                                                   |
| Page title and "+ New chat"          | Reuse `Header` (`customActions`) and `Button` (`variant="primary"`, `iconStart={<RiAddLine />}`) from `@backstage/ui`. |
| `Container`, labelled fields, search | Reuse `Container`, `TextField` / `SearchField`, `Select` from `@backstage/ui`.                                         |
| `UserListPicker` look                | Reproduce with CSS modules: grey box, uppercase header with count, white rows.                                         |
| `CatalogFilterLayout`                | Reproduce as a CSS grid: a 270px filter column plus a fluid card.                                                      |

## Implementation approach

### Page structure (`AssistantPage.tsx`, `AssistantPage.module.css`)

`AssistantPageContent` accepts an optional `title` prop (default: the `agentName` route param). It renders:

```
<Header title={title} customActions={<Button variant="primary" iconStart={<RiAddLine/>} onPress={newConversation}>New chat</Button>} />
<Container>
  <div className={styles.layout}>          // grid: 270px | 1fr, gap --bui-space-4, under 900px: 1 column
    <HistorySidebar .../>                  // filter column
    <section className={styles.card} aria-label="Conversation">
      <div className={styles.cardHeader}>  // active conversation title, or "New chat"
      <Thread />                           // scrolls inside the card
      <div className={styles.footer}> RunErrorBanner + Composer </div>   // docked, not floating
    </section>
  </div>
</Container>
```

- Remove the `topBar` and its kebab `Menu`, `collapsed` / `toggleCollapsed` / `readCollapsed` / `COLLAPSED_KEY`.
- Add `drawerOpen` state, used only when `useNarrowViewport()` is true. Selecting a conversation closes the
  drawer, as `selectConversation` already collapses the floating sidebar today.
- The card is `--bui-bg-neutral-1` (white in the light theme) with `--bui-border-1`, `--bui-radius-3` and a
  fixed height of `calc(100vh - header)`, so the thread scrolls inside the card and the composer stays at its
  bottom. The thread, run and error logic are unchanged.
- The card header title comes from the active conversation: `conversationTitle` for the selected session, or
  "New chat" when there is none.

### Filter column (`HistorySidebar.tsx`, `HistorySidebar.module.css`)

Remove the title row, collapse toggle, rail variant and `New chat` button (it is in the header). Render, in
order:

1. Read-only labelled **Agent** field (the route's agent name).
2. Read-only labelled **Model** field: a button showing the model id and status, opening the popover with
   `ModelStatusCard`. Extract the popover body from `ModelSelector.tsx` and reuse it. `Composer` stops
   rendering `ModelSelector`.
3. Labelled **Search** `TextField`, always visible, with a clear button (replaces the search toggle).
4. Labelled **Show** `Select` with All / Pinned (replaces the filter icon; same `pinnedOnly` state and
   `filterConversations`).
5. The grouped list, from `ConversationHistory`.

Notices (loading, unavailable with retry, empty, no match, opening, action error) keep their text and roles.
`conversations`, `isOpeningConversation` and the callbacks keep their props. The props `title`, `collapsed`
and `onToggleCollapsed` are removed; `model` is added for the Model field. In the narrow viewport the same
column renders in a drawer (absolute panel over the card, as the current floating sidebar does) toggled by a
"Conversations" button above the card.

### Grouped list (`ConversationHistory.tsx`)

Each `<section aria-label={group.label}>` becomes a grey box. The header is an uppercase `h3`
(`text-transform: uppercase`, 12px, bold) with the group's `conversations.length` right-aligned. Rows are
white, with a hover state and `aria-current="true"` highlighting the selected row. The pin icon, the row menu,
and the inline rename and delete forms are unchanged. `groupConversations` and `filterConversations` are
unchanged.

### Composer (`Composer.tsx`, `Composer.module.css`)

Only wrappers and CSS change. Remove the `ModelSelector` from the bar, and move the `model` prop to the page
for the sidebar's Model field. The tools `+` popover, the chip, send and cancel stay as they are. Make
`.wrapper` a normal block at the bottom of the card, not a floating element.

### Legacy page and new frontend system page

- `components-ofs/AgentPage/AgentPage.tsx`: drop its own `Header`, and render `<AssistantPageContent title={title} />`
  inside `FullPage`. This keeps one header.
- `extensions/assistant-page.tsx`: no change. The framework supplies the plugin header; the content supplies
  `Header`. Check in the dev app (`yarn start`, http://localhost:3000/aws-genai-assistant/<agent>) that the two
  rows look like the catalog.

### Error handling and validation

No new external input, request or failure path. Existing handling is kept: conversation action errors
(`role="alert"`), open errors (page state, `RunErrorBanner`), run errors, and retry on the unavailable
catalogues. The title prop is optional, falls back to the route's `agentName`, and a missing `agentName` still
throws. Invariant "one page header" is owned by `AssistantPageContent`, the only place that renders `Header`.

## Tests

- `HistorySidebar.test.tsx`: update for the labelled fields, no collapse toggle or rail, always-visible search
  with a clear button, the All/Pinned select, uppercase group headers with counts, and the Model field opening
  the status popover. Keep the row menu, rename, delete, pin and notices assertions.
- `AssistantPage.test.tsx`: assert the header title (agent name or `title` prop), the "New chat" button starting
  a new conversation, no kebab menu, no stored collapse key, the "Conversations" button and drawer under 900px
  (closes on select), and the card header title.
- `Composer.test.tsx`: remove the model button assertions. The tools tests stay as they are.
- `groupConversations.test.ts` and `filterConversations.test.ts`: no change.
- Run from `workspaces/aws`: `yarn test <paths>`, `yarn tsc:full`, `yarn lint --fix`, `yarn prettier --write`.
  Run `yarn build:api-reports` only if the `AgentChatPage` or exported props change.

## Docs and release

- Openspec change `add-aws-genai-assistant-tools-history-status`: add a "Follow-up: catalog look" section to
  `proposal.md` with these decisions. Update `design.md` (the layout section), `tasks.md` (new section 4), and
  the specs `assistant-page` (header, card, drawer, no rail) and `conversation-history` (uppercase groups with
  counts, labelled search and filter).
- Update the plugin README and docs screenshots if they show the old layout.
- Add a patch changeset for `@alithya-oss/backstage-plugins-aws-genai`, written for adopters: "The Assistant
  page now follows the look of the Software Catalog page."
- New files need an Apache 2.0 header with the current year; do not change the years of existing files.

## Concurrency with `feat/aws-genai-tools-from-actions-registry`

- Keep `ComposerToolsPopover.tsx`, `ToolGroups.tsx` and `useAgentCatalogs.ts` untouched. In `Composer.tsx`, only
  remove the `ModelSelector` and its prop, and leave the tools props.
- Keep `AssistantPage.tsx` edits to the layout JSX and drawer state. Do not touch the `tools`, `enabledActions`,
  `disabledTools` logic.
- Use small commits (header and layout, filter column, grouped list, composer wrappers, tests, docs), so the
  final rebase onto that branch is mechanical. The composer commit is the likeliest conflict. Do not push.

## Out of scope

Backend changes, moving tools into the left column, an agent or model switcher, a support button, a custom
breadcrumb, a theme change, and changes to the conversation thread or run logic.
