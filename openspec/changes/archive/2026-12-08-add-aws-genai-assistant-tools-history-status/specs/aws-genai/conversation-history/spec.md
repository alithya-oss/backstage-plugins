## ADDED Requirements

### Requirement: Renaming, pinning and deleting a conversation

The backend SHALL let a user rename, pin or unpin and delete their own
conversations. A title SHALL be trimmed and 1 to 80 characters, otherwise the
request is refused with 400. A conversation the user does not own, or that does not
exist, SHALL answer 404. Deleting SHALL remove the conversation and its messages.

#### Scenario: Foreign conversation

- **WHEN** a user patches or deletes another user's conversation
- **THEN** the response is 404 and nothing changes

#### Scenario: Delete removes messages

- **WHEN** a user deletes a conversation
- **THEN** it and its stored turns can no longer be read

### Requirement: Pinned conversations first

The conversation list SHALL carry a `pinned` flag and order pinned conversations
before others, then newest first.

#### Scenario: Pinned order

- **WHEN** an older conversation is pinned
- **THEN** it is listed before newer unpinned ones

### Requirement: Grouped history in the filter column

The history SHALL render each recency group (Pinned, Today, Yesterday, Previous 7 days,
Earlier) as a grey box with an uppercase header showing the number of conversations in
the group and white rows, the open conversation highlighted. The column SHALL offer a
labelled search field with a clear button and a labelled Show select (All or Pinned).

#### Scenario: Group counts

- **WHEN** a group holds two conversations
- **THEN** its header shows the group name and 2

#### Scenario: Clearing the search

- **WHEN** the user presses the clear button of the search field
- **THEN** all conversations of the current Show filter are listed again
