---
'@alithya-oss/backstage-plugins-aws-genai': minor
---

Added a chat modal that opens from the Search page, the Software Catalog and catalog entity pages, with the entity, search term or filters as removable context. It can be configured under `genai.chatModal`, hands the conversation over to the Assistant page, and is available to the old frontend system as `AgentChatModal`. The Assistant page now opens a conversation from a link. No breaking changes and no configuration is required.
