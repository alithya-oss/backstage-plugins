## 1. Composer controls

- [x] 1.1 In `Composer.tsx`, render Send as a round `ButtonIcon` with `RiArrowUpLine` and `aria-label="Send"`, still disabled for an empty prompt
- [x] 1.2 Render the in-flight control as a round secondary `ButtonIcon` with `RiStopCircleLine`, `aria-label="Stop"` and the `.stop` danger-color class, inside `ComposerPrimitive.Cancel`
- [x] 1.3 Add `.round` and `.stop` to `Composer.module.css` using `--bui-radius-full` and `--bui-fg-danger`

## 2. Chat modal trigger

- [x] 2.1 In `ChatModalHost.tsx`, render the trigger as a round `ButtonIcon` with `aria-label="Ask the assistant"`, `RiSparklingLine`, or `RiLoader4Line` while a run is in flight, and no text
- [x] 2.2 Add the round radius to `.trigger` in `ChatModal.module.css`, keeping its fixed position

## 3. Tests, checks and release notes

- [x] 3.1 Update the tests that find the stop control by the name "Cancel" to use "Stop", and assert Send is disabled for an empty prompt and replaced by Stop during a run
- [x] 3.2 Assert the trigger is a button named "Ask the assistant" with no visible text, on the routes where it shows
- [x] 3.3 In `workspaces/aws`: `yarn tsc`, `yarn lint` and `yarn test plugins/aws-genai/src/components` pass, and `yarn build:api-reports:only` shows no change
- [x] 3.4 Check the three controls in the dev app in light and dark themes
- [x] 3.5 Add a `patch` changeset for `@alithya-oss/backstage-plugins-aws-genai` that mentions the "Cancel" to "Stop" rename
