---
'@alithya-oss/backstage-plugins-aws-genai-backend': minor
---

Added `GET /v1/agents/:agent/tools`, which lists the registered actions an agent's `genai.agents.<name>.actions` allowlist grants. `POST /v1/chat` now honours the optional `enabledActions` field: omitted keeps every granted action, an empty array runs without tools, and names the allowlist does not grant are ignored.
