---
'@alithya-oss/backstage-plugins-aws-genai-agent-langgraph': minor
---

Tool calls now report their result, and a failing tool returns its error to the model instead of ending the run. A new opt-in `reasoning` setting per agent shows the model's reasoning for Claude on Amazon Bedrock, OpenAI reasoning models and Ollama; unsupported combinations are rejected at startup. Conversation trimming no longer fails on reasoning or tool content.
