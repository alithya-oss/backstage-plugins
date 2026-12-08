## Why

The chat controls of the `aws-genai` assistant mix styles: the floating control
that opens the chat modal is a text button reading "Ask", the composer's send
control is a paper-plane icon, and the control that stops a run is a text
button reading "Cancel". Round icon-only controls with familiar icons take less
room, look like the chat tools users already know, and name the stop action the
way the answer marks it ("Stopped").

## What Changes

- The floating control that opens the chat modal becomes a round icon-only
  button showing the sparkle icon, or a spinner while a run is in flight. Its
  accessible name stays "Ask the assistant".
- The composer's send control, shared by the Assistant page and the chat modal,
  becomes a round icon-only button with an up arrow (`ri-arrow-up-line`). Its
  accessible name stays "Send".
- While a run is in flight, the send control is replaced by a round icon-only
  stop control with a stop icon (`ri-stop-circle-line`) in the theme's danger
  color. Its accessible name changes from "Cancel" to "Stop".
- The assistant page spec is corrected to say a stopped run keeps its partial
  answer, as the shipped behavior and the `assistant-turn` spec already state.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `aws-genai/assistant-page`: the run lifecycle requirement names the send and
  stop controls and their appearance, and keeps the partial answer of a stopped
  run.
- `aws-genai/chat-modal`: the requirement for opening the modal describes the
  floating control as a round icon-only button.

## Impact

- Code: `aws-genai/src/components/AssistantPage/Composer.tsx` and its CSS module,
  `aws-genai/src/components/ChatModal/ChatModalHost.tsx` and
  `ChatModal.module.css`, and the tests that find the stop control by its name.
- Adopters' end-to-end tests that look up the button named "Cancel" in the
  composer need to look for "Stop" instead.
- No change to the backend, the public API reports or configuration. A `patch`
  changeset for `@alithya-oss/backstage-plugins-aws-genai`.
- Out of scope: the historical chat page's send button and the "Send edited
  message" button of the edit form.
