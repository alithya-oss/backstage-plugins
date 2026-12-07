---
'@alithya-oss/backstage-plugins-aws-genai-backend': minor
---

**BREAKING**: agents now discover their tools from the actions registry (all `backend.actions.pluginSources`) instead of a name list. The tool list and the Assistant page show each tool's real ID, title, description and attributes.

What changed: `genai.agents.<name>.tools` can now be an object with `include`, `exclude` (globs on action IDs, such as `catalog:*`) and `attributes` (`readOnly`, `destructive`, `idempotent`). An agent without a filter gets every registry action except destructive ones and the actions of the `aws-genai` plugin, so it cannot call itself. The core search actions enabled by `genai.registerCoreActions` belong to `aws-genai`, so name them in `include` if you want them.

Why it is breaking: an agent with neither `actions` nor `tools` used to get no registry actions and now gets all non-destructive ones. The search-index coverage endpoint is now computed from the discovered tools.

Migration:

- Replace `actions: [search-catalog]` with `tools: { include: ['aws-genai:search-catalog'] }`, using the IDs shown in the Assistant page tools popover.
- To offer a destructive action, include it explicitly or set `tools.attributes.destructive: true`. It then starts switched off in each chat.
- To let an agent use the `aws-genai` actions, such as `query-agent-<name>`, add `aws-genai:*` or the exact ID to `include`.
- `tools` as a list of toolkit tools keeps working.
- The old `actions` list still works for this release: each bare name maps to the one registry action ending in that name, with a deprecation warning. Unmatched or ambiguous names are skipped with a warning. If `tools` is an object, `actions` is ignored. `actions` is removed in the next release.
