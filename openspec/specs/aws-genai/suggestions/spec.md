# aws-genai/suggestions Specification

## Purpose

Defines the per-agent suggestions shown before a conversation starts and the model follow-up prompts shown after an answer.

## Requirements

### Requirement: Suggestions

The page SHALL show configured per-agent suggestions in the empty state, and model follow-ups after an answer only when `followUps` is enabled.

#### Scenario: Follow-up failure

- **WHEN** the follow-up call fails or times out
- **THEN** the answer is unaffected and no suggestions appear
