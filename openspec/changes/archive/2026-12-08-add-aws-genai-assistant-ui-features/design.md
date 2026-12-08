## Context

The full design is `.agents/tasks/aws-genai-assistant-ui/design.md` (approved);
the phase plan is `.agents/tasks/aws-genai-assistant-ui/plan.md`.

## Decisions

- New events are opt-in through `ChatRequest.features`; legacy clients see old shapes.
- The assistant turn is an ordered `parts` list, stored in a nullable `parts` column.
- Approval uses LangGraph `interrupt` and `Command` resume; arguments come from the checkpoint.
- Branching forks the LangGraph checkpoint and needs a persistent checkpointer.
- Phases stack: P2, P3, P4 and P5 branch from the previous phase until it merges.

## Risks

- Provider reasoning output is not testable automatically; fixtures plus a manual check.
- Branch migration backfills existing rows; it is additive and reversible by ignoring columns.
