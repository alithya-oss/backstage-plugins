---
'@alithya-oss/backstage-plugins-aws-genai-backend': minor
---

Conversation history for the Assistant page.

- New routes, both scoped to the calling user: `GET /v1/conversations/:agent`
  lists the user's most recent conversations with the agent (newest first, titled,
  bounded at 50, optional `?limit=`), and `GET /v1/conversations/:agent/:sessionId`
  returns the stored turns in order with their tool invocations and an
  `interrupted` marker. A conversation the caller does not own answers 404.
- New migration `20260901_conversation_history`: a nullable `title` on
  `chat_sessions` and a `chat_session_messages` table. It is additive and rolls
  back cleanly.
- `POST /v1/chat` now stores the prompt and reply of a run for an authenticated
  end user. A run cancelled before any text stores nothing, a run that fails after
  some text is stored as interrupted, and a storage failure is logged without
  failing the run. The title comes from the first prompt and is never rewritten.
- `POST /v1/chat` naming a conversation the caller does not own is refused with
  404, and an ended conversation with 409 (both stay readable). The refusal is now
  returned before the event stream starts instead of inside a 200 response.
