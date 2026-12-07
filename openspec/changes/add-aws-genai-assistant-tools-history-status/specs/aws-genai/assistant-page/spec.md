## ADDED Requirements

### Requirement: History sidebar and composer controls

The page SHALL show a left history sidebar and, beside it, the conversation and a
floating composer, instead of a tabbed side panel. The sidebar SHALL offer a New chat
entry, search by title, an All/Pinned filter, collapse to a rail, and the conversations
grouped as Pinned, Today, Yesterday, Previous 7 days and Earlier, each on one truncated
line with a menu to rename, pin or unpin and delete (with confirmation). Deleting the
active conversation starts a new chat. The composer SHALL hold a "+" popover and a chip
with the grouped tool switches and the search index switches, and a read-only model
button whose popover shows the model card with a "Check connection" button that never
runs on page load. The legacy `AgentChatPage` export SHALL render the same page.

#### Scenario: Grouped history

- **WHEN** the page loads
- **THEN** conversations appear in the sidebar under their recency group, pinned first

#### Scenario: Search narrows the list

- **WHEN** the user types in the sidebar search
- **THEN** only conversations whose title contains the text remain and empty groups are hidden

#### Scenario: Collapsing the sidebar

- **WHEN** the user collapses the sidebar
- **THEN** only a rail with the toggle and New chat remains, and the choice is remembered

#### Scenario: Connection check is explicit

- **WHEN** the model popover opens
- **THEN** no connection check runs until the user presses "Check connection"

#### Scenario: Switches limit the next run

- **WHEN** the user switches a tool off in the popover
- **THEN** the next run is sent without that tool
