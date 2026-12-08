---
'@alithya-oss/backstage-plugins-aws-genai': patch
---

The chat modal's floating button, and the composer's Send and Stop buttons, are now round icon-only buttons. Send shows an up arrow, and the button that stops a running answer shows a red stop icon. That button is now labelled "Stop" instead of "Cancel", so end-to-end tests that look it up by the name "Cancel" need to use "Stop".
