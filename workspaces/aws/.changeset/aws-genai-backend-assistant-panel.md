---
'@alithya-oss/backstage-plugins-aws-genai-backend': minor
---

Added routes to read and check the configured model, and to rename, pin and delete conversations. Peer agents now appear in the tool list. This release adds a database migration that runs on start-up (a pinned flag on stored conversations). Deleting a conversation is permanent.
