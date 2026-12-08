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

The backend MUST reject a second concurrent run on a session with 409.

#### Scenario: Double submit

- **WHEN** a run is in flight and another arrives for the same session
- **THEN** the second gets 409
