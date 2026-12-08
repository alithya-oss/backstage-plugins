## ADDED Requirements

### Requirement: Opening a conversation from a link

The Assistant page SHALL read an optional `session` query parameter once on load
and open that conversation. Without the parameter the page MUST behave as before.

#### Scenario: Session in the link

- **WHEN** the page loads with `?session=<id>` for a conversation of the user
- **THEN** that conversation is opened

#### Scenario: No parameter

- **WHEN** the page loads without `session`
- **THEN** a new chat is shown
