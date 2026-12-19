# aws-genai/strands-state Specification

## Purpose

TBD - created by archiving change add-strands-agent-support. Update Purpose after archive.

## Requirements

### Requirement: Conversation state in the plugin database

By default the `strands` agent type SHALL persist conversation state in the
`aws-genai` plugin database, so a conversation survives a backend restart and
works across several backend instances. State SHALL be scoped to the session
id, and one session MUST NOT read another's.

#### Scenario: Conversation resumes after restart

- **WHEN** the backend restarts between two messages of one session
- **THEN** the second message sees the earlier turns

#### Scenario: Sessions are isolated

- **WHEN** two sessions run at the same time
- **THEN** each sees only its own messages

### Requirement: Strands session manager state

An agent SHALL be able to select a Strands session manager as its state backend
through configuration. The configuration SHALL name the session manager and its
settings. Branching and approval requirements SHALL still hold with this
backend, or startup SHALL fail with a message that says which capability the
chosen session manager cannot support.

#### Scenario: Session manager selected

- **WHEN** an agent selects a supported session manager
- **THEN** conversation state is stored through it and not in the plugin database

#### Scenario: Unsupported capability

- **WHEN** the chosen session manager cannot back approval or branching
- **THEN** startup fails for that agent and the message names the capability

#### Scenario: State backend is per agent

- **WHEN** two agents select different state backends
- **THEN** each uses its own and neither affects the other
