# AWS GenAI Assistant: catalog look, open decisions

Request: "the assistant panel should look like the from the catalog" (screenshot of /catalog).
Nothing is implemented. Please answer each decision, or reply "go with recommendations".

## Findings that shape the options

- The new-frontend catalog page (`NfsDefaultCatalogPage`) is: the framework plugin header (the
  "Catalog" breadcrumb row with icon), `Header` from `@backstage/ui` (title left, primary `ButtonLink`
  "+ Create" in `customActions`), `Container`, and `CatalogFilterLayout` (MUI `Grid`, filters `lg=2`,
  content `lg=10`).
- The filter column is `DefaultFilters`. `UserListPicker` (the grey PERSONAL / MY COMPANY box) is MUI and
  bound to `useEntityList()`, so it cannot list conversations.
- aws-genai depends on `@backstage/ui`, `core-plugin-api`, `frontend-plugin-api`, `@remixicon/react`,
  `@assistant-ui/react`. It does not depend on `core-components`, `plugin-catalog-react`, `plugin-catalog`
  or MUI.
- The new-frontend `PageBlueprint` page renders no `Header` today, only the framework plugin header
  ("Chat Assistant", robot icon). The legacy `AgentPage` already wraps `AssistantPageContent` in
  `FullPage` + `Header` from `@backstage/ui`.
- `HistorySidebar` / `ConversationHistory` already group rows (Pinned, Today, Yesterday, Previous 7 days,
  Earlier) with search, an All/Pinned filter and a per-row menu (rename, pin, delete).

## Reuse versus reproduce

| Piece                                         | Choice                                                                                | Why                                                                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Breadcrumb row with icon                      | Reuse (framework plugin header)                                                       | Already rendered from plugin `title` and `icon`.                                                       |
| Page title + "New chat" button                | Reuse `Header` (`customActions`) and `Button` from `@backstage/ui`                    | Same primitives as the catalog.                                                                        |
| `Container`, labelled `Select`, `SearchField` | Reuse from `@backstage/ui`                                                            | Same as the catalog.                                                                                   |
| `UserListPicker`                              | Reproduce (CSS module, `--bui-*` tokens)                                              | Bound to the entity list. Adding `plugin-catalog-react` and MUI would pull MUI into a BUI-only plugin. |
| `CatalogFilterLayout`                         | Reproduce (CSS grid, about 270px + fluid, collapses at the existing 900px breakpoint) | It is MUI `Grid`.                                                                                      |

## Decision 1: Which parts take the catalog look

```
A) Left panel only                      B) Whole page, conversation in a card
[Chat Assistant]                        [Chat Assistant]
 <agent>            [+ New chat]         <agent>                    [+ New chat]
+-------------+  conversation as is     +-----------+ +-----------------------------+
| Agent  [v]  |  centered, pills,       | Agent [v] | | Conversation (3)    [search]|
| ┌─────────┐ |  floating composer      | ┌───────┐ | |  user pill                  |
| │PINNED   │ |                         | │PINNED │ | |  assistant markdown         |
| │ ▸ row 1 │ |                         | │ ▸ row │ | |  [ composer ]               |
| └─────────┘ |                         | └───────┘ | +-----------------------------+
+-------------+                         +-----------+
```

- A: small change (sidebar and header only), but the page is half Gemini, half catalog.
- B: matches the screenshot (main content in a white card with a header). Touches
  `AssistantPage.module.css`, `Thread.module.css`, `Composer.module.css`; no thread or composer logic change.

**Recommendation: B.**

## Decision 2: History as the grouped list, and where agent/model/tools go

```
 Agent        [ my-agent        v ]    <- labelled, read-only (agent comes from the route)
 Model        [ model-id  ok  v ]      <- read-only, opens status + Check connection
 Search       [ Search conversations x]
 Filter       [ All             v ]    <- All / Pinned
 ┌────────────────────────────────┐   grey box
 │ PINNED                       1 │   uppercase header, count right-aligned
 │ ┌────────────────────────────┐ │
 │ │ 📌 Release notes draft    ⋮│ │   white rows; selected = highlighted;
 │ └────────────────────────────┘ │   ⋮ on hover/focus
 │ TODAY                        3 │
 │ │ Fix IAM role              ⋮ │ │
 │ EARLIER                      7 │
 └────────────────────────────────┘
```

- Groups: uppercase PINNED / TODAY / YESTERDAY / PREVIOUS 7 DAYS / EARLIER, each in its own grey box with
  white rows and the existing per-row menu and inline rename/delete forms.
- Counts: a conversation has no per-row count, so the count goes on the group header (`TODAY 3`), in the
  slot where the catalog shows "Owned 0". Alternative: no counts.
- Agent and Model become read-only labelled fields in the left column (the agent is fixed by the route, so
  a selectable control would be decoration). The Model field replaces the composer's model button.
- Tools stay in the composer with the popover unchanged. Alternative: move tools to the left column as
  "filter-like" controls. Closest to the catalog, but it rewrites the tools popover and conflicts with the
  tools-registry branch, and tools are per-chat, not page-level filters.

**Recommendation:** uppercase groups with header counts, read-only Agent and Model fields in the left
column, tools stay in the composer.

## Decision 3: What remains from the Gemini layout

| Element                             | Recommendation                                                                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Collapse rail                       | Remove. Under 900px the column becomes a "Conversations" button opening a drawer (like the catalog "Filters" button). Drops the stored `COLLAPSED_KEY` preference. |
| Centered conversation (about 52rem) | Keep, inside the card                                                                                                                                              |
| User pills, bubble-less markdown    | Keep                                                                                                                                                               |
| Floating composer                   | Dock it at the bottom of the card; same controls, logic untouched                                                                                                  |
| Scroll-to-bottom button, disclaimer | Keep                                                                                                                                                               |
| Top-bar kebab menu                  | Remove ("New chat" moves to the header)                                                                                                                            |

**Recommendation:** as in the table.

## Decision 4: Page header

```
[🤖 Chat Assistant]                              <- framework plugin header (breadcrumb row)
 <agent name>                       [+ New chat] <- BUI Header
```

- Title: agent name from the route (the product name is already in the breadcrumb row).
- Breadcrumb: no custom one in the new frontend system; the plugin header supplies it.
- Top-right: primary "+ New chat" (equivalent of "+ Create"). No support button (no `core-components`).
- Legacy `AgentPage`: move the `Header` into `AssistantPageContent` and let the legacy page pass its
  `title` prop, so there is only one header.

**Recommendation:** as above.

## Risks from the concurrent tools-registry work

- Likely conflicts in `AssistantPage.tsx`, `Composer.tsx`, `Composer.module.css`, `ComposerToolsPopover.tsx`.
  Keep tool props and `ToolsPopover` untouched and change only wrappers and CSS.
- Small commits on this branch; the composer restyle is the risky one for the rebase onto
  `feat/aws-genai-tools-from-actions-registry`.
- `ToolGroups` and `useAgentCatalogs` are out of scope here.

## Planned work after approval

- Files: `AssistantPage.tsx` + CSS, `HistorySidebar` (becomes the filter column), `ConversationHistory`
  (grouped boxes, counts), `Thread.module.css`, `Composer.module.css`, legacy `AgentPage`,
  `useNarrowViewport`.
- Tests: update `HistorySidebar.test.tsx` and `AssistantPage.test.tsx` (header, New chat button, group
  headers with counts, drawer under 900px, no collapse rail). `groupConversations` and
  `filterConversations` unchanged.
- Docs: follow-up in the openspec change (`proposal.md`, `design.md`, `tasks.md`,
  `assistant-page/spec.md`, `conversation-history/spec.md`), README and docs screenshots if present, and a
  patch changeset.

## Answers needed

1. A or B (recommend B)
2. Accept, or change: counts yes/no; Agent/Model in the left column yes/no; tools stay in the composer yes/no
3. Accept, or change
4. Accept, or change
