## Context

`DefaultAgentService` (about 1,420 lines) in `aws-genai-backend/src/service/`
holds three groups of work: running a chat (`stream()` and its private helpers
`planRun`, `branchToContinue`, `prepareResume`, `findPausedTurn`,
`supersedePending`, `latestCheckpoint`, `updateStoredTurn`), conversation reads
and edits, and the agent registry. `stream()` itself is about 310 lines and does,
in order:

1. destructure options, resolve the principal and the agent;
2. check the request (approval answers, branching, session ownership, ended);
3. reserve the conversation in the in-memory `inFlight` set;
4. plan the run: fresh, resume after approvals, supersede pending approvals,
   branch or continue the head branch, starting checkpoint;
5. resolve page context and call `agent.stream()`;
6. decorate the stream: sources, then output cut, then approval audit;
7. record turns (append, or update the paused turn), then follow-ups, and release
   the reservation when the stream settles.

Existing tests drive the service end to end with a fake agent and session store:
`DefaultAgentService.test.ts`, `.approval.test.ts`, `.branching.test.ts` and
`.followUps.test.ts`. They cover the double-submit 409, supersede, branch
refusals and follow-ups, but not lock release after a stop or a setup failure,
the supersede round limit, sources beyond the output cut, or follow-ups on resume.

## Goals / Non-Goals

**Goals:**

- `stream()` reads as the sequence of steps above, each a named unit with its
  inputs and outputs in its signature.
- Each step can be unit-tested without a full run; the end-to-end tests keep
  passing unchanged.
- Each behavior in this change's spec deltas has a test that fails if the
  behavior breaks.

**Non-Goals:**

- Changing the `AgentService` interface, the router, `recordTurns`, `limits`,
  `extractSources`, `withFollowUps` or `ApprovalAudit`. They are reused as they are.
- Moving the conversation read and edit methods or the agent registry out of
  `DefaultAgentService`. That split is independent and can follow.
- Replacing the in-memory run lock with a shared one for several backend
  instances.

## Decisions

**Steps live in a `service/run/` folder, one module per step.**

```
service/run/
  validateRunRequest.ts   pure: options + principal type → throws InputError
  RunLock.ts              acquire(sessionId) → release(); ConflictError if held
  RunPlanner.ts           planRun, branchToContinue, prepareResume,
                          supersedePending, findPausedTurn → RunPlan
  startAgentRun.ts        context + plan → agent.stream(...)
  decorateRunStream.ts    sources → limitToolOutputs → audit.watch
  finishRun.ts            recordTurns (append or update) → withFollowUps
                          → onSettled(release)
```

Alternative: keep the steps as private methods of `DefaultAgentService`. That
shortens `stream()` but leaves the steps testable only through the class and
keeps the file at its current size. Separate modules let each step take only the
collaborators it uses.

**Steps get their collaborators passed in.** `RunPlanner` is a class built with
the session store, the approval audit, the logger and a peer-tools getter,
because its methods share them and call each other. The other steps are plain
functions taking an options object. Alternative: one `RunContext` object passed
to every step. That hides which step reads what, which is what makes the current
method hard to change.

**One value carries the plan between steps.** The fields `stream()` now spreads
across locals (`plan`, `decisions`, `approved`, `continueFrom`,
`startCheckpoint`, `prompt`, `storesTurns`, `interactive`) become one `RunPlan`
type returned by `RunPlanner`, so `startAgentRun` and `finishRun` read a single
input.

**The lock owns its release.** `RunLock.acquire` returns a release function that
is safe to call twice. `stream()` wraps everything after `acquire` in one
`try`/`catch` that releases on a thrown error, and `finishRun` hands the same
release to `onSettled`. This keeps the two release paths the specs now require,
completion or cancel and setup failure, in one place.

**Characterization tests first, then one step per commit.** New tests go into
the existing `DefaultAgentService*.test.ts` files against the current code and
must pass before any code moves. Each extraction then moves one step, adds its
unit test, and keeps every existing test green. Behavior does not change, so no
test is edited to make an extraction pass. A needed edit is a sign the step
changed behavior.

## Risks / Trade-offs

- [The order of the stream decorators matters: sources must see output before
  the cut] → `decorateRunStream` fixes the order in one place, and the new
  "Tool output longer than the limit" test fails if it is swapped.
- [A step called with a missing optional field behaves differently from today,
  for example `parentId` `undefined` versus `null`] → `RunPlan` keeps the same
  optional fields and the branching tests cover both values.
- [Partial extraction leaves the code in a mixed state] → each commit is
  complete, so stopping after any task leaves working code.
- [The new modules are internal but could leak into the package's public API] →
  nothing is exported from `src/index.ts`, and `yarn build:api-reports:only`
  must show no change.

## Migration Plan

Internal only. No configuration, data or API migration. A `patch` changeset for
`@alithya-oss/backstage-plugins-aws-genai-backend` records the refactor.
Rolling back means reverting the commits.

## Open Questions

- What a run does with a gated tool when the caller cannot answer approvals
  (a service caller, or a user request without `canApprove`). The refactor keeps
  today's behavior, whatever it is, and this can be specified in a later change.
