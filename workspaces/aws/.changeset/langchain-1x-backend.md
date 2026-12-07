---
'@alithya-oss/backstage-plugins-aws-genai-backend': minor
---

Upgraded to `@langchain/core` 1.x. Breaking change: modules that add custom tools or agent types must also use `@langchain/core` 1.x. Bump the `@langchain/core` dependency of those modules to `^1.5.2` so that only one copy is installed.
