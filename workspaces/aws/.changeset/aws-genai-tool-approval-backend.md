---
'@alithya-oss/backstage-plugins-aws-genai-backend': minor
---

The chat endpoint can pause a run for approval of a tool call and continue it from the user's answer. Requests, decisions and approved runs are logged and sent to the audit service as `tool-approval`. An approval that is not answered in time counts as denied, and a new message denies what is pending. Destructive actions an agent opts in now ask for approval by default.
