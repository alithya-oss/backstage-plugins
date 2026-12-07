## ADDED Requirements

### Requirement: Status and history tabs

The side panel SHALL offer a New chat action and STATUS and HISTORY tabs. STATUS
shows the model card (provider, model, region or endpoint, state badge, "Check
connection" button that never runs on page load) and tools grouped with counts.
HISTORY groups conversations as Pinned, Today, Yesterday, Previous 7 days and
Earlier, with rename, pin and delete (with confirmation) per row. Deleting the
active conversation starts a new chat.

#### Scenario: Grouped history

- **WHEN** the user opens HISTORY
- **THEN** conversations appear under their recency group, pinned first

#### Scenario: Connection check is explicit

- **WHEN** the panel opens
- **THEN** no connection check runs until the user presses "Check connection"
