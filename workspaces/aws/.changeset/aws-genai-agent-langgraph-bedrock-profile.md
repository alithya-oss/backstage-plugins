---
'@alithya-oss/backstage-plugins-aws-genai-agent-langgraph': minor
---

Added the optional `bedrock.profile` setting to choose the AWS CLI profile used to authenticate Bedrock requests. Profiles using SSO, `credential_process` or static keys are supported. When unset, the default AWS SDK credential chain is used as before.
