## Why

The composer of the `aws-genai` assistant floats at the bottom of the
conversation but is as wide as the text and fully opaque, so it hides the lines
that scroll under it and gives no sense of what is behind it. Chat tools users
know, such as Gemini, inset the prompt so the ends of the lines stay readable
beside it and blur the text behind it. Correcting the last prompt also takes a
pointer today: the user has to find the message and press Edit, where chat
tools offer the Up arrow key.

## What Changes

- The composer of the Assistant page and of the chat modal stays centered over
  the conversation column, and is inset by about four characters on each side,
  so the ends of the lines that scroll under it stay readable.
- The composer's background becomes translucent and blurs the conversation
  behind it.
- Pressing the Up arrow key in an empty composer opens the edit form of the
  user's last message, when that message can still be edited. Sending the edit
  creates a new version, as the Edit button does.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `aws-genai/assistant-page`: add the floating composer's placement and
  translucency.
- `aws-genai/branching`: add the Up arrow shortcut that edits the last message.

## Impact

- Code: `aws-genai/src/components/AssistantPage/Thread.module.css`,
  `Composer.tsx` and `Composer.module.css`, `BranchControls.tsx`, and their
  tests.
- No change to the backend, the public API reports or configuration. A `patch`
  changeset for `@alithya-oss/backstage-plugins-aws-genai`.
