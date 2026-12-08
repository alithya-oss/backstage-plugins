# AWS Generative AI plugin for Backstage - Common

This a common plugin package for Backstage related to Generative AI. For more information see the [documentation](../aws-genai/README.md).

It exports the request and response types (`types`, such as `ChatRequest`, `ChatContext`, `ConversationTurn` and `ToolApproval`), the zod schema of the streamed events (`events`: `EventSchema` and `ChatEvent`) and `DefaultAgentClient` (`client`).
