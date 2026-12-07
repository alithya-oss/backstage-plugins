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
  A new database migration adds `chat_sessions.pinned` and runs on start-up.
