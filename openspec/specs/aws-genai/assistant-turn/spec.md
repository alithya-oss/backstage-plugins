# aws-genai/assistant-turn Specification

## Purpose

Defines how an assistant answer is streamed and shown: the order of its parts, tool results, optional reasoning, what a stopped run keeps, and that a conversation takes one run at a time.

## Requirements

### Requirement: Ordered message parts

The assistant page SHALL render an assistant answer as an ordered list of reasoning, text, tool-call and source parts in the order the agent produced them.

#### Scenario: Text between tool calls

- **WHEN** the agent writes text, calls a tool, then writes more text
- **THEN** the page shows text, the tool card, then the second text in that order

### Requirement: Tool results

A tool card SHALL show Running until its result arrives, then Done or Failed with the output.

#### Scenario: Failing tool

- **WHEN** a tool returns an error
- **THEN** the card shows Failed and the model can continue

### Requirement: Opt-in reasoning

Reasoning SHALL be requested only for agents that enable it and MUST be collapsed once the answer text starts.

#### Scenario: Reasoning disabled

- **WHEN** an agent has no reasoning config
- **THEN** no reasoning part is produced

### Requirement: Cancel keeps the partial answer

Stopping a run SHALL keep the partial answer on screen marked Stopped.

#### Scenario: Stop

- **WHEN** the user stops a run
- **THEN** the partial text remains and matches the stored conversation after reload

### Requirement: One run per session

The backend MUST reject a second concurrent run on a session with 409. A
session SHALL accept a new run again as soon as the previous run ends, whether
it completed, failed, was stopped by the client, or was refused after the
session was reserved but before the agent started.

#### Scenario: Double submit

- **WHEN** a run is in flight and another arrives for the same session
- **THEN** the second gets 409

#### Scenario: Run after a stopped run

- **WHEN** the client stops a run and then sends a new message on the same
  session
- **THEN** the new run starts and is not refused with 409

#### Scenario: Run after a setup failure

- **WHEN** a run fails before the agent starts, for example because a pending
  approval could not be cleared
- **THEN** the next run on the same session is not refused with 409

### Requirement: Refusing an invalid run request

The backend SHALL refuse a run request before starting the agent when the
request cannot apply to the conversation it names. Answers to approvals given
without a conversation, answers to approvals combined with an edit, a
regeneration or client message ids, and a request naming a stored parent
message or asking for a regeneration without a conversation MUST be refused
with 400. A request that names any parent message, including the start of the
conversation, or asks for a regeneration from a caller that is not a signed-in
user MUST be refused with 400. A conversation that does
not exist, or that the caller does not own, MUST answer 404. A conversation
that was ended MUST answer 409. A refused request MUST NOT start a run or store
any turn.

#### Scenario: Approval answers without a conversation

- **WHEN** a run request carries approval answers and no conversation id
- **THEN** the response is 400 and no run starts

#### Scenario: Approval answers that also edit a message

- **WHEN** a run request carries approval answers and a parent message id
- **THEN** the response is 400 and no run starts

#### Scenario: Regeneration without a conversation

- **WHEN** a run request asks to regenerate an answer and names no conversation
- **THEN** the response is 400 and no run starts

#### Scenario: Edit by a service caller

- **WHEN** a caller authenticated as a service sends a run request with a parent
  message id
- **THEN** the response is 400 and no run starts

#### Scenario: Another user's conversation

- **WHEN** a run request names a conversation the caller does not own
- **THEN** the response is 404 and the conversation is unchanged

#### Scenario: Ended conversation

- **WHEN** a run request names a conversation that was ended
- **THEN** the response is 409 and no turn is stored
