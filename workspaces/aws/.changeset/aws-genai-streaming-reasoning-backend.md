---
'@alithya-oss/backstage-plugins-aws-genai-backend': minor
---

The chat stream only sends the optional events a client asks for, keeps idle connections open with a comment every 15 seconds, and refuses a second run on a conversation that already has one in flight (409). Tool results are capped by `genai.chat.maxToolOutputBytes` (default 64 KiB) and stored reasoning by `genai.chat.maxReasoningChars` (default 16000). A database migration stores the order of reasoning, text and tool calls of each answer; it runs on start-up.
