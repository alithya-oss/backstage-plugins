# Decisions: discover agent tools from the actions registry

Status: APPROVED by the user ("I agree with all four recommendations").

## 1. Per-agent `actions` config replaced by `tools` filters

Rationale: mirrors the mcpActions include/exclude model, so adopters learn one filter language, and tools are no longer hard-coded by name.

```yaml
genai:
  agents:
    <name>:
      tools:
        include: ['catalog:*', 'scaffolder:execute-template'] # optional globs on action IDs
        exclude: ['catalog:unregister-*'] # optional globs on action IDs
        attributes: # optional; only actions matching every set key
          readOnly: true
          destructive: false
          idempotent: true
```

Defaults when `tools` is absent: all registry actions from all plugin sources, except destructive ones and except `aws-genai.*` (decision 4). Exclude wins over include. Setting `attributes.destructive: true` or an include that matches a destructive action opts in.

## 2. Destructive actions

Rationale: the agent can modify the catalog and run templates, so the safe default is to hide them. No confirmation UI (out of scope).

- Hidden by default through the default filter in decision 1.
- When an adopter opts in via `include`, they are listed in the Assistant UI tools popover and are OFF by default in the per-chat switches.

## 3. Backward compatibility for legacy `actions`

Rationale: avoids breaking existing configs for one release while steering adopters to the new shape.

- Legacy `genai.agents.<n>.actions` bare names (e.g. `search-catalog`) are mapped to the unique registry ID ending in that name and treated as `tools.include` entries.
- A deprecation warning is logged for each legacy entry.
- Ambiguous or unmatched names: warn and skip, never fail startup.
- A changeset with migration notes is required. Removal is planned for the next release.
- If both `actions` and `tools` are set, `tools` wins and the legacy list is ignored with a warning.

## 4. Self-calls

Rationale: prevents an agent from recursively calling itself through its own actions; peer agents remain the supported way for agents to call other agents.

- `aws-genai.*` actions are excluded from an agent's tool list by default.
- Re-includable with an explicit `tools.include: ['aws-genai:*']`.

## Unchanged

- Peer agents remain their own group in the UI and tool list.
- Per-chat switches ("n of m enabled") stay.
- Tool entries carry the real registry ID, title, description and attributes, and the UI groups them by source plugin.
