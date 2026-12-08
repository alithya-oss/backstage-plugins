## Why

The Assistant page showed the model in the filter column, away from the prompt.
Users expect to read and inspect the model where they type, as in Gemini.

## What Changes

- **Selector in the composer**: a compact button left of Send shows the model name with a chevron. Its popover shows the agent and the model status, with the opt-in Check connection.
- **Filter column**: the Agent and Model fields are removed; the page title already names the agent.
- **Chat modal**: the same composer, so the same selector; the old Model status block in the toolbar is replaced by a read-only status chip in the header.
- Read-only: no model switching, no new endpoint, no config change.

## Capabilities

### Modified Capabilities

- `aws-genai/assistant-page`: where the model status lives.

## Impact

Frontend only (`@alithya-oss/backstage-plugins-aws-genai`), patch changeset. No API, backend or config change.
