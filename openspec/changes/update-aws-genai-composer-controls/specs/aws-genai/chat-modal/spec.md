## MODIFIED Requirements

### Requirement: Opening the chat modal from Search, Catalog and entity pages

The plugin SHALL show an accessible "Ask the assistant" control on the search
page, the catalog index and every catalog entity page, and an entry in the entity
page menu. The floating control SHALL be a round, icon-only button with the
accessible name "Ask the assistant", showing the assistant's sparkle icon, or a
progress icon while a run of the modal is in flight. It MUST NOT render a floating
control on other routes. The dialog SHALL trap focus, close on Escape, return
focus to the trigger and be full screen on narrow viewports.

#### Scenario: Control on a supported page

- **WHEN** the user is on `/search`, `/catalog` or an entity page
- **THEN** the round "Ask the assistant" control is visible, shows no text label,
  and opens the modal

#### Scenario: Control during a run

- **WHEN** the modal was closed while its answer still streams
- **THEN** the floating control shows the progress icon until the run ends

#### Scenario: No control elsewhere

- **WHEN** the user is on any other route
- **THEN** no floating control is rendered

#### Scenario: Closing during a run

- **WHEN** the user closes the modal while an answer streams
- **THEN** the run is not aborted
