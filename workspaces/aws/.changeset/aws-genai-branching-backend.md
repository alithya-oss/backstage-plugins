---
'@alithya-oss/backstage-plugins-aws-genai-backend': minor
---

Conversations can branch: a chat request can edit an earlier message or regenerate an answer, and the agent continues from the point that was edited. A database migration turns existing conversations into a single branch on start-up. Older messages can only be branched while the agent still holds their checkpoint, which needs persistent agent memory across restarts. Deploy the backend before the frontend.
