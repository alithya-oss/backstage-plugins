# AWS Generative AI plugin for Backstage - Backend

This a backend plugin package for Backstage related to Generative AI. For more information see the [documentation](../aws-genai/README.md).

## Chat context

`POST /v1/chat` accepts an optional `context` with references only: an entity
reference, or a search term and filters, or catalog filters. Invalid values are
refused with 400. For an entity the backend reads it with the credentials of the
caller, so catalog permissions apply, and gives the agent a text of at most 2000
characters for that run. It is not stored in the conversation or its title. Only
the annotation keys listed in `genai.chatModal.contextAnnotations` (default none)
are shown. See the [Chat modal documentation](../../docs/genai/chat-modal.md).

## Streaming

`POST /v1/chat` takes an optional `features` list (`toolResults`, `reasoning`,
`approvals`, `sources`, `suggestions`, `done`) naming the optional events the client understands; the stream carries
nothing else, so older clients are unaffected. Unknown names are ignored. The
stream sends a keep-alive comment every 15 seconds. A second run on a
conversation that has one in flight is refused with 409. Tool results are cut
at `genai.chat.maxToolOutputBytes` (default 65536) in the stream and the stored
conversation, and stored reasoning at `genai.chat.maxReasoningChars` (default 16000) per answer. A database migration (already applied on start-up) adds the ordered parts of each answer to
the stored messages and runs on start-up; answers stored before it read as their
tool calls followed by their text.

## Tool approval

A tool call that an agent's `tools.approval` setting gates stops the run and
sends an `ApprovalRequestEvent` (the `approvals` feature) followed by a
`DoneEvent` of `approval`. `POST /v1/chat` then takes
`resume: { approvals: [{ approvalId, decision: 'approve' | 'reject', reason? }] }`
in place of `userMessage`, with an answer for every pending approval. A body
with both or neither is `400`, as are more than 20 answers, an unknown
`decision` and a `reason` over 500 characters. Answers that match nothing
pending, or name an action the run no longer offers, are `409`. An expired
request is run as a rejection, and a new message first rejects what is pending.
Decisions are logged and sent to the `auditor` service as `tool-approval`.
See [Approving tool calls](../../docs/genai/actions-and-tools.md#approving-tool-calls).

## Sources

`POST /v1/chat` sends a `SourceEvent` per source an answer cites (the `sources`
feature), found by extractors in the output of tool calls and stored with the
answer. Built-in extractors cover TechDocs and the catalog. Add more with
`genaiSourceExtractorsExtensionPoint` from the node package. An extractor that
throws is logged at `warn` and finds nothing. See
[Sources](../../docs/genai/actions-and-tools.md#sources).

## Suggestions

An agent can set `suggestions` (at most 6, 200 characters each), served by
`GET /v1/agents/:agent/suggestions`, and `followUps: { enabled, model? }`. With
it, `POST /v1/chat` sends a `SuggestionsEvent` of up to three prompts after the
answer when the client asks for the `suggestions` feature. The extra model call
runs after the answer, is dropped after 5 seconds and its failure is only logged
at `debug`. See [Suggestions](../../docs/genai/assistant-page.md#suggestions).

## Branches

`POST /v1/chat` takes `parentMessageId` (the stored answer a new message
follows, `null` for the start of the conversation) to edit a message, and
`regenerate: true` with the id of a user message to answer it again, each as a
new branch, plus optional `messageIds: { user?, assistant? }` for the turns it
stores. The run forks the agent's checkpoint recorded for that point. A
`parentMessageId` outside the session, or of the wrong role, is `400`; a point
the agent can no longer start from is `409`. `GET
/v1/conversations/:agent/:sessionId?branches=all` lists every turn with `id`,
`parentId`, `checkpointId` and `canBranch`, and the `headId`; without the
query the route returns the branch shown, as before. `PUT
/v1/conversations/:agent/:sessionId/head` with `{ "messageId" }` keeps the
conversation on a branch. A migration adds message ids, parents and checkpoints
to stored turns and turns existing conversations into one branch. See
[Branches](../../docs/genai/langgraph-agent.md#branches).

## Assistant page routes

Besides chat, the backend serves the routes behind the Assistant page, all
authenticated and scoped to the signed-in user:

- `GET /v1/agents/:agent/model` returns the configured model without calling it.
- `POST /v1/agents/:agent/model/check` probes the model service (5 second
  timeout, cached for 30 seconds). Bedrock is never probed. Responses never
  contain API keys, profile names or URL user information.
- `PATCH /v1/conversations/:agent/:sessionId` with `{ "title"?, "pinned"? }`
  renames or pins a conversation. `DELETE` on the same path removes the
  conversation and its messages permanently (hard delete).
- `GET /v1/agents/:agent/tools` lists the actions discovered from the actions registry (with ID, plugin and attributes), selected by the agent's `tools` filter, and the peer agents of the agent.
  The `chat_sessions.pinned` column, added by a migration that runs on start-up, backs pinning.
- `GET /v1/agents/:agent/suggestions`, `GET /v1/agents/:agent/search-indexes`, `GET /v1/conversations/:agent` and `GET /v1/session/:agent/:sessionId` serve suggestions, search indexes, the conversation list and the stored session.
- `POST /v1/generate`, `POST /v1/mcp/:agent` and `POST /v1/endSession` serve non-streaming calls, the MCP entry point and session end.
- `GET /health` and `/v1/index` are the only unauthenticated paths.

## Run pipeline

`POST /v1/chat` runs through `DefaultAgentService.stream`, which composes the steps in `src/service/run/` in this order:

1. `validateRunRequest` checks the request shape and throws an input error (400).
2. `RunLock` takes an in-memory lock on the session. A second run on the same session gets a conflict (409). The lock covers one backend instance and its release is idempotent.
3. `RunPlanner` decides what the run is: a fresh message, a resume after approval, a superseding message, or a branch (edit or regenerate). `approvalStates` marks pending tool calls and finds unanswered ones for it.
4. `startAgentRun` resolves the page context and calls the agent's `stream`.
5. `decorateRunStream` extracts sources, cuts long tool outputs and audits approvals.
6. `finishRun` stores the turns (for user principals), adds follow-ups and releases the lock when the stream settles.

If a step after the lock fails, the lock is released and the error is rethrown.
