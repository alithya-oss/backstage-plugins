# aws-genai/tool-approval Specification

## Purpose

Defines how a tool call that needs the user's approval pauses a run, how approval, rejection, expiry and superseding are handled, and which arguments run once a call is approved.

## Requirements

### Requirement: Approval before gated tools

A tool matching `tools.approval` SHALL pause the run before any side effect and
wait for the user's decision. When a new message arrives on a conversation that
waits for approvals, the backend SHALL reject every pending approval as
superseded before it sends the new message to the model, and the conversation's
stored turn SHALL show those approvals as superseded. If approvals are still
pending after a bounded number of attempts, the backend MUST refuse the new
message with 409 and MUST NOT send it to the model.

#### Scenario: Approve

- **WHEN** the user approves
- **THEN** the action runs with the approving user's credentials and the answer continues

#### Scenario: Reject, expiry or supersede

- **WHEN** the user rejects, 30 minutes pass, or a new message or Stop arrives
- **THEN** the action does not run and the model is told it was denied

#### Scenario: Pending approvals cannot be cleared

- **WHEN** a new message arrives and the model keeps producing calls that need
  approval each time the pending ones are rejected
- **THEN** after the bounded number of attempts the request fails with 409 and the
  new message is not sent to the model

### Requirement: Server-side arguments

The server MUST execute the arguments stored in the checkpoint and MUST reject unknown approval ids with 409.

#### Scenario: Invented id

- **WHEN** a resume names an approval id with no pending interrupt
- **THEN** the request fails with 409
