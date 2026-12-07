## ADDED Requirements

### Requirement: Advertising peer agents as tools

The tool catalogue SHALL also list the peer agents the agent is configured with,
marked with kind `agent`, while actions carry kind `action`.

#### Scenario: Peer agent listed

- **WHEN** an agent is configured with a peer agent
- **THEN** the tools of that agent include an entry of kind `agent` for it
