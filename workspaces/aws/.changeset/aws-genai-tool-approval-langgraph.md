---
'@alithya-oss/backstage-plugins-aws-genai-agent-langgraph': minor
---

An agent can ask the user to approve a tool call before it runs. Set `tools.approval` to name the actions that ask; destructive actions that an agent opts in now ask by default, and `destructive: skip` turns that off. Calls without a user to ask, such as from another agent, are refused.
