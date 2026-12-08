## Why

The method of the `aws-genai` backend that starts a chat run has grown to about
310 lines as streaming, tool approval, sources, follow-ups and branching each
added a step to it. Request checks, the per-conversation run lock, run planning,
stream decoration and turn recording are now interleaved in one body, so a
change to one of them risks the others, and most of them can only be tested
through a full run. Several behaviors clients rely on are enforced there but
are not written in any spec, so a refactor has nothing to check against.

## What Changes

- Specify the run behaviors the backend already has but no spec states: how an
  invalid run request is refused, that the run lock is released whatever way a
  run ends, what happens when pending approvals cannot be cleared, that sources
  are read before tool outputs are cut, and when follow-ups are generated.
- Split the run method into named steps (request checks, run lock, run plan,
  agent start, stream decoration, recording and follow-ups), each testable on
  its own.
- Add characterization tests for the specified behaviors before moving code, and
  keep them passing after every step.
- No change to the HTTP API, the streamed events, stored data or configuration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `aws-genai/assistant-turn`: add the refusal rules for an invalid run request,
  and state that a conversation's run lock is released however the run ends.
- `aws-genai/tool-approval`: state what happens when a new message arrives and
  the pending approvals cannot be cleared.
- `aws-genai/sources-and-tool-ui`: state that sources are read from the full tool
  output, before it is cut to the configured size.
- `aws-genai/suggestions`: state that follow-ups are generated after the turns
  are stored, and never for a run that resumes after an approval.

## Impact

- Code: `workspaces/aws/plugins/aws-genai-backend/src/service/DefaultAgentService.ts`
  and new modules next to it for the extracted steps; tests in the same folder.
- No change to other packages, the public API reports, the frontend, or
  configuration. A patch changeset for `aws-genai-backend` records the internal
  change.
- Out of scope, each a candidate for its own change: the frontend
  `useAssistantThread` hook, a shared helper for the web search modules, and
  model creation in the LangGraph agent.
