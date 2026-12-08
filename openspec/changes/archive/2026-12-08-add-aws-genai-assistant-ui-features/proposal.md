## Why

The AWS GenAI Assistant streams text but shows tool calls stuck on "Running",
drops model reasoning, cannot ask before running a destructive action, shows no
sources, renders every tool as raw JSON, offers no follow-up prompts and cannot
edit or regenerate a message. This change brings the assistant-ui feature set to
the assistant page and the chat modal.

## What Changes

- **P1 Streaming, reasoning, tools**: ordered message parts, tool results and ids,
  a terminal `done` event, keep-alive, cancel keeps the partial answer,
  opt-in reasoning, tool output cap, per-session in-flight guard.
- **P2 Approval**: per-agent `tools.approval`; LangGraph interrupt and resume.
- **P3 Sources and generative UI**: source extractors with an extension point,
  built-in tool UIs, `AssistantToolUiBlueprint`.
- **P4 Suggestions**: static per-agent suggestions, opt-in model follow-ups.
- **P5 Branching**: edit and regenerate by forking the LangGraph checkpoint.
- Item 9 of the request repeats "Approval"; treated as a duplicate of P2.

### Decisions

Recorded in `.agents/tasks/aws-genai-assistant-ui/decisions.md` (D0-D10).
Each phase is its own PR and its own changeset set.

## Capabilities

### New Capabilities

- `aws-genai/assistant-turn`, `aws-genai/tool-approval`,
  `aws-genai/sources-and-tool-ui`, `aws-genai/suggestions`, `aws-genai/branching`

### Modified Capabilities

- `aws-genai/assistant-page`: renders the new parts.

## Impact

Packages `aws-genai`, `aws-genai-backend`, `aws-genai-common`, `aws-genai-node`,
`aws-genai-agent-langgraph`. Additive Knex migrations (P1 `parts`, P5 branch columns).
New optional config; defaults keep existing behavior.
