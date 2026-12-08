## ADDED Requirements

### Requirement: Editing the last message from the keyboard

Pressing the Up arrow key, without a modifier key, in the composer of the
Assistant page or of the chat modal SHALL open the edit form of the user's last
message in the shown branch and move the focus into it, when the composer holds
no text, no run is in flight, and that message can still be edited. Otherwise
the key SHALL keep its usual behavior. Sending the edit form SHALL create a new
version of the message as the Edit control does.

#### Scenario: Up arrow in an empty composer

- **WHEN** the composer is empty, no run is in flight, and the user presses the Up
  arrow key
- **THEN** the last user message opens in its edit form with the focus in it and
  its text ready to change

#### Scenario: Composer with text

- **WHEN** the composer holds text and the user presses the Up arrow key
- **THEN** no edit form opens and the caret moves as usual

#### Scenario: Message that can no longer be edited

- **WHEN** the last user message no longer offers Edit, because its checkpoint
  cannot be resumed
- **THEN** pressing the Up arrow key in the empty composer opens no edit form

#### Scenario: Run in flight

- **WHEN** a run is in flight and the user presses the Up arrow key in the empty
  composer
- **THEN** no edit form opens
