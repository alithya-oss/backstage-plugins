---
'@alithya-oss/backstage-plugins-aws-genai': patch
---

The historical chat page at `/aws-genai/:agentName` is deprecated and shows a notice with a link to the Assistant page of the same agent. It still works and will be removed in a future release. Point your sidebar entry at `aws-genai-assistant/<agent>`, and switch the old page off with `page:aws-genai: false` under `app.extensions`. Tests that snapshot the old page will see the new notice.
