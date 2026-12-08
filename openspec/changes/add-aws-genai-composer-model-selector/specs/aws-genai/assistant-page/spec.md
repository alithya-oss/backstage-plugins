## ADDED Requirements

### Requirement: Model selector in the composer

The composer of the Assistant page and of the chat modal SHALL show a read-only model selector left of the send control. The selector MUST show the model name and open a popover with the agent name, the model status and an opt-in connection check. The popover MUST close on Escape and return focus to the selector. The page MUST NOT show Agent or Model fields in its filter column.

#### Scenario: Opening the selector

- **WHEN** the user activates the selector
- **THEN** the popover shows the agent, the provider, the model and its status
- **AND** no connection check runs until the user presses Check connection

#### Scenario: Status unavailable

- **WHEN** the model status cannot be read
- **THEN** the selector reads "Model" and the popover offers a retry

#### Scenario: Chat modal

- **WHEN** the chat modal is open
- **THEN** its composer shows the same selector and its header shows a read-only status chip
