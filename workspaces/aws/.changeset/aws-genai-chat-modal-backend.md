---
'@alithya-oss/backstage-plugins-aws-genai-backend': minor
---

Chat requests may carry the page the user is on. Entities are read with the user's own catalog permissions and the context is never saved in conversation history or titles. Entity annotations are shown to the agent only when listed in `genai.chatModal.contextAnnotations`. No breaking changes and no configuration is required.
