# Design: Gemini-style layout for the AWS GenAI Assistant page

Status: DESIGN_APPROVED. The user approved 1A, 2A, 3A, 4A, 5A, 6A and the designer assumptions (footer avatar and name, no settings gear, filter icon toggles All/Pinned, kebab holds only "New chat").

## Overview

The Assistant page (`workspaces/aws/plugins/aws-genai/src/components/AssistantPage`) is restyled and recomposed. The history moves from a Status/History tabbed right panel into a full-height left sidebar. The thread becomes a centered column (max-width 768px) with right-aligned user pills and bubble-less assistant markdown. The composer becomes a floating rounded card holding the controls that today live in the panel. A scroll-to-bottom button floats above it.

Stack is unchanged and locked: React 18, `@backstage/ui` (Button, ButtonIcon, Menu, MenuTrigger, Popover, Switch, Badge, Text, TextField, Tooltip if available), `@remixicon/react`, `@assistant-ui/react` primitives, CSS modules in `@layer components` using `--bui-*` tokens (light/dark come from tokens, no hard-coded colors). No new dependencies. All state, hooks and API calls from PR #298 are reused as is: `useAssistantThread`, `useAgentTools`, `useSearchIndexes`, `useConversations`, `useModelStatus`, `groupConversations`, `groupTools`.

## Current state (findings)

- `AssistantPage.tsx` owns all state and renders `Thread`, `RunErrorBanner`, `Composer`, and `SidePanel` (Tabs: Status = `ModelStatusCard` + `ToolGroups` + index switches; History = `ConversationHistory`).
- The agent is fixed by the route param `:agentName` (`/aws-genai-assistant/:agentName`). `AgentApi` has no "list agents" call, so there is nothing to select between inside the page today. "Agent selection" in PR #298 means the route.
- The legacy `AgentChatPage` renders `components-ofs/AgentPage` -> `components/AgentPage` (`AgentPageContent`, the old ChatHistory/ChatInput/ToolsModal UI). It does not render `AssistantPageContent`. So "both entry points" requires a decision on the legacy page (see Open decision 6, added by me).
- `Composer` is a plain textarea plus Send/Cancel. `Thread` uses `ThreadPrimitive.Viewport`, which already auto-follows; there is no scroll-to-bottom control.
- No user-profile hook is used in the plugin. `@backstage/core-plugin-api` `identityApiRef`/`useApi` (legacy-safe) or `@backstage/frontend-plugin-api` `identityApiRef` provide `getProfileInfo()`.

## Component structure

```
AssistantPageContent            (state owner, unchanged logic)
├─ HistorySidebar               NEW, replaces SidePanel (left, full height)
│   ├─ header: title, search toggle, collapse toggle
│   ├─ New chat entry
│   ├─ search input (filters by title, client-side)
│   ├─ section "All" (+ filter icon: All / Pinned) -> ConversationHistory
│   │     └─ row: truncated title, active pill, per-row Menu (Pin/Unpin, Rename, Delete)
│   └─ footer: avatar + display name (+ settings gear, see below)
└─ main
    ├─ header bar: sidebar toggle when collapsed/narrow, kebab Menu (top right)
    ├─ Thread                   centered column, pills, bubble-less markdown, ScrollToBottom
    ├─ RunErrorBanner           inside the column above the composer
    └─ Composer                 floating card + disclaimer line
        ├─ textarea ("Ask the assistant")
        ├─ left: "+" button -> Popover (tools, search indexes)   [Decision 1]
        ├─ chip: active tool summary, e.g. "Tools 5 of 7"
        ├─ right: model/agent selector button -> Popover (ModelStatusCard) [Decisions 2, 3]
        └─ Send / Cancel
```

### File changes (all under `workspaces/aws/plugins/aws-genai/src/components/AssistantPage/` unless noted)

- `AssistantPage.tsx`: new layout (sidebar + main), `sidebarCollapsed` and `searchQuery` state, pass tools/indexes/model props to `Composer`. Remove the `panelOpen` toggle bar.
- `HistorySidebar.tsx` + `HistorySidebar.module.css`: new. Absorbs conversation list, loading/error/empty notices, `conversationActionError`, "Opening conversation…".
- `ConversationHistory.tsx`: row becomes one-line truncated title with per-row kebab `Menu` replacing the inline pin/rename/delete buttons; keeps `groupConversations` recency headings; rename stays an inline edit inside the row; delete keeps its current confirm step. Accepts a `query` prop (case-insensitive title filter; groups with no matches are hidden).
- `Composer.tsx` + `Composer.module.css`: floating card (`--bui-bg-neutral-1`, `--bui-border-1`, `--bui-radius-4`, shadow token if present, else border only), disclaimer `Text` below. Gets `ComposerControls` props (tools, indexes, model, disabled sets, toggles).
- `ComposerToolsPopover.tsx`: new, wraps existing `ToolGroups` and the index switches (`noIndexEnabled` warning kept).
- `ModelSelector.tsx`: new, button showing `model.status.modelId` (fallback "Model"), popover with `ModelStatusCard` and its Check connection button.
- `Thread.tsx` + `Thread.module.css`: centered column `max-width: 768px; margin-inline: auto`; `.userBubble` becomes right-aligned pill (`border-radius: var(--bui-radius-4)`, `--bui-bg-neutral-2`, max-width 80%); `.assistantTurn` loses any background/border and spans the column. Add `ThreadPrimitive.ScrollToBottom` (asChild `ButtonIcon`, `RiArrowDownLine`, absolutely positioned above the composer, hidden by the primitive when at bottom). Empty state becomes a centered greeting.
- `MarkdownText.tsx` / `MarkdownContent`: verify headings, tables (horizontal scroll wrapper) and code blocks fit the column; CSS only.
- `SidePanel.tsx`, `SidePanel.module.css`, `SidePanel.test.tsx`: removed or reduced per Decision 5 (`Unavailable`, `Section`, `Loading` helpers move to a shared `notices.tsx`).
- `useNarrowViewport.ts`: reused. Below 900px the sidebar becomes an overlay drawer toggled from the header bar.
- Legacy page: per Decision 6.

## State

Page-level (in `AssistantPageContent`): existing `disabledTools`, `disabledIndexes`, `isOpeningConversation`, `openError`, `conversationActionError`; replaced `panelOpen` with `sidebarOpen` (default open on wide, closed on narrow); new `searchQuery` and `pinnedOnly` filter. Collapse state persists in `localStorage` under `aws-genai.sidebar.collapsed` (read in an initializer, guarded by try/catch; failure falls back to open). Per-chat tool switches stay per page mount, as today; they are not reset by New chat (unchanged behavior, noted so it is not mistaken for a regression).

Scroll-to-bottom visibility is owned by `ThreadPrimitive.ScrollToBottom` (it disables itself at bottom), so no scroll state is added.

## Error handling and validation

No new backend calls. Failure behavior is inherited and must stay identical: tool/index/model/conversation list failures render inline "unavailable" notice with Retry (recoverable, no log, shown where the control lives: in the popover for tools/model, in the sidebar for conversations); rename/pin/delete failures set `conversationActionError` shown at the top of the sidebar list with `role="alert"`; run and open failures go to `RunErrorBanner`. Unloaded tool/index catalogue still sends `undefined` (agent defaults), so a failed catalogue never blocks sending.

Inputs: search query is optional, string, trimmed, matched against `title` only, no length cap needed (client-side filter, no request). Rename keeps existing rule (non-empty trimmed title, else the edit is cancelled). Avatar/name: if `getProfileInfo()` rejects or lacks a name, show a generic user icon and "Signed in"; never throw.

Invariants: the enabled-tool/index lists sent with a run are computed once in `AssistantPageContent` (`enabledActions`, `enabledSearchIndexes`); child components never compute them, so moving the switches cannot change what is sent.

## Accessibility and theming

Sidebar is `<nav aria-label="Conversations">`; active row `aria-current="true"` as now; per-row menu trigger has `aria-label="Conversation options"`; popovers use BUI `Popover`/`Menu` (focus trap, Esc to close). Collapse toggle has `aria-expanded`. Colors only via `--bui-*` tokens; verify in light and dark in the dev app. The page must fill the Backstage content area: root is `height: 100%`, `min-height: 0` as today, and sidebar and thread scroll independently.

## Tests

Update/add (React Testing Library, `screen` and `findBy*`, no test IDs):

- `HistorySidebar.test.tsx` (migrated from `SidePanel.test.tsx`): groups render, search filters and hides empty groups, collapse hides the list and toggles `aria-expanded`, per-row menu pin/rename/delete call the right handlers, delete confirm, action error alert, unavailable + Retry, New chat.
- `Composer.test.tsx`: "+" opens the tools popover, switches call `onToggleTool`/`onToggleIndex`, "n of m enabled" present, model selector shows the model id, Check connection is only called on press, Send/Cancel behavior kept, disclaimer text rendered.
- `Thread` test: user pill and assistant markdown render, no bubble class on assistant; scroll-to-bottom control appears when scrolled up (jsdom has no layout, so assert the control is wired via primitive and mock viewport state if needed; otherwise cover visually).
- `AssistantPage.test.tsx`: adapt to the new structure; assert run request carries only enabled tools after toggling in the popover; selecting a conversation loads turns.
- Unit: `groupConversations` unchanged; add a pure `filterConversations(query)` test.
- Manual (dev app `workspaces/aws/packages/app`): light/dark, narrow viewport, long titles, long markdown table, streaming while scrolled up.
- Checks before PR: `yarn tsc:full`, `yarn lint --fix`, `yarn prettier --write`, `yarn build:api-reports` (no public API change expected), changeset for `@alithya-oss/backstage-plugins-aws-genai` (check the package name in `package.json`).

## Decisions (approved by the user)

1. **Where tools and switches live.**
   - A. "+" popover in the composer plus a chip showing "n of m" (recommended). Matches Gemini; keeps switches one click from the input; costs a popover with up to ~20 switches, so the popover needs scroll and grouped sections.
   - B. Keep a right-hand panel. Zero new UI, but a second column fights the centered-column layout and contradicts the Gemini look.
2. **Where model status and Check connection live.**
   - A. Inside the model selector popover in the composer (recommended). Model name is visible on the button; the status badge and the opt-in Check connection are one click away; no extra header chrome.
   - B. A header element in the main bar. Always visible but crowds the bar and duplicates the composer's model label.
3. **Does the agent selector become the composer model selector?**
   - The agent comes from the route and there is no list-agents API, so a real switcher is not possible without backend work.
   - A. The selector is read-only for the model: shows model id, popover shows status, no switching (recommended). The agent name appears as the sidebar title.
   - B. Add a list-agents endpoint and make it a real switcher. More scope across backend, common and frontend; defer.
4. **Mic and attachments.**
   - A. Omit both (recommended). No backend support; dead controls mislead users.
   - B. Show them disabled with a tooltip "Not available". Closer visual match, but suggests a roadmap.
   - The "+" button then opens only tools/indexes.
5. **Remove the Status/History tabbed panel?**
   - A. Remove entirely; delete `SidePanel` and its tests, move content into sidebar/composer (recommended). One source of truth, no dead code.
   - B. Keep it behind the kebab menu as a "Settings" dialog. Extra surface to maintain, duplicates the popovers.
6. **Added by me: legacy `AgentChatPage`.** It currently renders the old `AgentPageContent`, not the Assistant page.
   - A. Point `AgentPageImpl` at `AssistantPageContent` so both entry points get the new layout (recommended; needs the legacy route to provide `:agentName`, so check `rootRouteRef` path and fall back to the old default agent name if missing).
   - B. Leave the legacy page on the old UI. Smaller change, but the request says both must work with this layout.

Also assumed (tell me if wrong): the sidebar footer shows avatar and name; the settings gear is omitted unless Decision 5 = B; the filter icon offers All/Pinned; the kebab menu holds "New chat" and "Clear..."-free items only (initially New chat), no new features.
