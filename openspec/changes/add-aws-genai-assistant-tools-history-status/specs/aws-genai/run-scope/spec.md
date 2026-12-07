## ADDED Requirements

### Requirement: Advertising peer agents as tools

The tool catalogue SHALL also list the peer agents the agent is configured with,
marked with kind `agent`, while actions carry kind `action`.

#### Scenario: Peer agent listed

- **WHEN** an agent is configured with a peer agent
- **THEN** the tools of that agent include an entry of kind `agent` for it

### Requirement: Tools discovered from the actions registry

The tools of an agent SHALL be discovered from the actions registry across all
plugin sources and selected by the agent's `tools` filter (`include`, `exclude`,
`attributes`, globs on action IDs, exclude winning). Without a filter the agent
SHALL get every action except destructive ones and those of the `aws-genai`
plugin. Each tool SHALL carry the registry ID, title, description and attributes.

#### Scenario: Default discovery

- **WHEN** an agent has no `tools` filter
- **THEN** its tools are the registry actions that are not destructive and not from `aws-genai`

#### Scenario: Opting in

- **WHEN** `tools.include` matches a destructive action or an `aws-genai` action
- **THEN** that action is offered

#### Scenario: Legacy names

- **WHEN** `actions` lists a bare name and `tools` is not an object
- **THEN** the name maps to the one registry ID ending in it and a deprecation warning is logged
- **AND** an unmatched or ambiguous name is skipped with a warning without failing start-up

#### Scenario: Both set

- **WHEN** `tools` is an object and `actions` is also set
- **THEN** `actions` is ignored with a warning
