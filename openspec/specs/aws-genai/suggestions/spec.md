# aws-genai/suggestions Specification

## Purpose

Defines the per-agent suggestions shown before a conversation starts and the model follow-up prompts shown after an answer.

## Requirements

### Requirement: Suggestions

The page SHALL show configured per-agent suggestions in the empty state, and
model follow-ups after an answer only when `followUps` is enabled. The backend
SHALL generate follow-ups only after the run's turns are stored, and SHALL NOT
generate them for a run that resumes after an approval decision.

#### Scenario: Follow-up failure

- **WHEN** the follow-up call fails or times out
- **THEN** the answer is unaffected and no suggestions appear

#### Scenario: Client leaves while follow-ups are generated

- **WHEN** the client disconnects after the answer ends and before the follow-ups
  arrive
- **THEN** the answer is stored in full and only the follow-ups are lost

#### Scenario: Run resumed after an approval

- **WHEN** a run resumes after the user answers an approval request
- **THEN** no follow-ups are generated for that run
