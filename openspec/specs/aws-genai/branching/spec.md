# aws-genai/branching Specification

## Purpose

Defines how editing a message or regenerating an answer starts a branch of the conversation, how branches are navigated, and when these controls are withheld.

## Requirements

### Requirement: Edit and regenerate

Editing a user message or regenerating an answer SHALL create a sibling branch with a picker, continuing from the matching checkpoint.

#### Scenario: Edit

- **WHEN** the user edits an earlier message
- **THEN** a new branch runs from that point and the picker shows 2/2

### Requirement: Unforkable checkpoints

Edit and Reload MUST be hidden when the checkpoint cannot be resumed.

#### Scenario: In-memory checkpointer after restart

- **WHEN** the checkpoint is gone
- **THEN** Edit and Reload are not offered
