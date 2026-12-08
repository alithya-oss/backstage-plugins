## 1. Characterization tests on the current code

- [ ] 1.1 Request refusals: approvals without a conversation, approvals with a parent message id or client message ids, parent message id or regeneration without a conversation, any parent message id from a service caller (400); another user's or unknown conversation (404); ended conversation (409). Each refused request starts no agent run and stores no turn
- [ ] 1.2 Run lock release: a new run on the same session is accepted after a completed run, after the client cancels the stream, and after a setup failure (pending approvals that cannot be cleared)
- [ ] 1.3 Supersede limit: when every rejection produces new pending approvals, the new message fails with 409 after the bounded number of rounds and is not sent to the agent
- [ ] 1.4 Sources before the cut: a tool output longer than the configured maximum reaches the client cut, and a source found only after the cut is still emitted
- [ ] 1.5 Follow-ups: generated after the turns are stored, and not generated for a run that resumes after an approval
- [ ] 1.6 All existing `DefaultAgentService*.test.ts` and new tests pass on the unchanged code

## 2. Extract the steps

- [ ] 2.1 `run/validateRunRequest.ts` with unit tests; `stream()` calls it in place of its guard block
- [ ] 2.2 `run/RunLock.ts` with unit tests (held → 409, double release is harmless); `stream()` uses it in place of the `inFlight` set
- [ ] 2.3 `run/RunPlanner.ts` holding `planRun`, `branchToContinue`, `prepareResume`, `findPausedTurn` and `supersedePending`, returning one `RunPlan`; unit tests for fresh, resume, supersede, edit, regenerate and continue-head plans
- [ ] 2.4 `run/startAgentRun.ts`: page context and the `agent.stream()` call from a `RunPlan`
- [ ] 2.5 `run/decorateRunStream.ts`: sources, then output cut, then audit, with a unit test on the order
- [ ] 2.6 `run/finishRun.ts`: turn recording (append or update the paused turn), follow-ups and release on settle
- [ ] 2.7 `stream()` reduced to the sequence of steps; remove the helpers it no longer uses from `DefaultAgentService`

## 3. Checks and release notes

- [ ] 3.1 In `workspaces/aws`: `yarn tsc`, `yarn lint`, and `yarn test plugins/aws-genai-backend` pass (the Postgres session-store suite needs Docker)
- [ ] 3.2 `yarn build:api-reports:only` shows no change to any `report.api.md`
- [ ] 3.3 Add a `patch` changeset for `@alithya-oss/backstage-plugins-aws-genai-backend`
