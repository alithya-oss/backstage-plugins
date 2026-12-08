# aws-genai/chat-modal Specification

## Purpose

Defines the chat modal the `aws-genai` plugin opens from the Search, Catalog and entity pages: how it is opened, what page context it sends, how that context is resolved and kept out of storage, which agent it talks to, and how a conversation moves to the Assistant page.

## Requirements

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

### Requirement: Context chip and reference-only transport

The modal SHALL show the page context as a removable chip and offer starter
prompts for it. The browser SHALL send only references: the entity reference, the
search term and filters, or the catalog filters. Removing the chip SHALL make the
following requests carry no `context`.

#### Scenario: Entity context

- **WHEN** the modal is opened from an entity page
- **THEN** the chip shows the entity reference and the request body holds only `kind` and `entityRef` as context

#### Scenario: Chip removed

- **WHEN** the user removes the chip and sends a message
- **THEN** the request has no `context`

### Requirement: Context resolved with the caller's permissions

The backend MUST validate `context`, refusing invalid values with 400, and MUST
read an entity with the credentials of the caller. When the entity cannot be read
within 3 seconds the backend SHALL tell the agent it could not be read and
continue the run. Only an allowlist of entity fields and the annotation keys in
`genai.chatModal.contextAnnotations` SHALL be shown to the agent, within 2000
characters.

#### Scenario: Entity the user cannot read

- **WHEN** the catalog denies the read
- **THEN** no entity data reaches the agent and the run continues

#### Scenario: Annotation not allowlisted

- **WHEN** an entity has an annotation whose key is not in `contextAnnotations`
- **THEN** the agent is not shown it

#### Scenario: Invalid context

- **WHEN** a request carries an unknown context kind
- **THEN** the backend responds 400

### Requirement: Context is not stored

The context text SHALL be given to the agent for one run only. It MUST NOT appear
in the stored user turn, the conversation title or the agent's saved messages.

#### Scenario: History and title

- **WHEN** a conversation starts from an entity page
- **THEN** the stored first turn and the title contain only what the user typed

### Requirement: Agent selection and disabling

The modal SHALL talk to `genai.chatModal.agent` (default `general`), or to the
agent set for the page in `genai.chatModal.surfaces`. With
`genai.chatModal.enabled` false, no control or modal SHALL be mounted.

#### Scenario: Per-page agent

- **WHEN** an agent is configured for the entity page
- **THEN** requests from entity pages use that agent name

#### Scenario: Disabled

- **WHEN** `genai.chatModal.enabled` is false
- **THEN** the app renders no trigger and no modal

### Requirement: Hand-off to the Assistant page

Once the backend reports a conversation ID, the modal SHALL offer "Open in
Assistant", which opens the Assistant page on that conversation and closes the
modal. The page context is not carried over.

#### Scenario: Open in Assistant

- **WHEN** the user chooses "Open in Assistant"
- **THEN** the Assistant page opens with that conversation and the modal is closed
