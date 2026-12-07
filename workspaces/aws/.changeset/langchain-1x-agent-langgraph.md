---
'@alithya-oss/backstage-plugins-aws-genai-agent-langgraph': minor
---

Upgraded to LangChain.js 1.x and LangGraph.js 1.x. No configuration changes are needed.

Breaking changes for adopters:

- Node.js 22 or later is required because the OpenAI client requires it.
- Custom tools passed to this agent must be created with `@langchain/core` 1.x.
- Conversations stored in the Backstage database by earlier versions have not been verified to resume after the upgrade. If a conversation fails to continue, start a new one.
- When using the Bedrock `profile` option, a bearer token set in the environment (`AWS_BEARER_TOKEN_BEDROCK`, or `BEDROCK_AWS_ACCESS_KEY_ID` with `BEDROCK_AWS_SECRET_ACCESS_KEY`) now takes precedence over the profile.

Streamed answers from models that return structured content now show their text instead of `[object Object]`.
