# AWS Generative AI plugin for Backstage - Backend

This a backend plugin package for Backstage related to Generative AI. For more information see the [documentation](../aws-genai/README.md).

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
