## ADDED Requirements

### Requirement: Floating composer over the conversation

The composer of the Assistant page and of the chat modal SHALL float over the
bottom of the conversation, centered on the conversation column. It SHALL be
narrower than the column by about four characters on each side, so the ends of
the lines that scroll under it stay visible beside it. Its background SHALL be
translucent and SHALL blur the conversation behind it. The notice under the
composer SHALL stay readable over the conversation behind it. The conversation SHALL
keep enough room below its last message that the message can be scrolled fully
above the composer.

#### Scenario: Text scrolls under the composer

- **WHEN** a conversation is longer than the view and the user scrolls it
- **THEN** the lines passing under the composer show through its background
  blurred, and about four characters of each line stay visible on both sides of
  it

#### Scenario: Notice under the composer

- **WHEN** conversation text scrolls behind the notice under the composer
- **THEN** the notice keeps a blurred background of its own and stays readable

#### Scenario: Last message stays reachable

- **WHEN** the user scrolls to the end of the conversation
- **THEN** the last message is shown entirely above the composer

#### Scenario: Narrow view

- **WHEN** the conversation column is narrower than its maximum width, such as in
  the chat modal on a small screen
- **THEN** the composer still leaves about four characters free on each side and
  stays centered on the column
