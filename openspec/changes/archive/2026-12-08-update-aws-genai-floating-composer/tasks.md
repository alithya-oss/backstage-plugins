## 1. Floating composer

- [x] 1.1 In `Thread.module.css`, set `.floatingInner` to `width: calc(min(48rem, 100%) - 8ch)`, keeping it centered
- [x] 1.2 In `Composer.module.css`, make `.root` translucent with `color-mix` on `--bui-bg-neutral-1` and add `backdrop-filter: blur(12px)`
- [x] 1.3 Give the notice under the composer the same translucent, blurred background, as a pill, so it stays readable over the conversation
- [x] 1.4 Raise the scroll-to-bottom arrow to `--bui-space-6` above the composer

## 2. Up arrow edits the last message

- [x] 2.1 In `Composer.tsx`, handle a plain Up arrow on an empty composer with no run in flight: begin editing the last user message when it can still branch, otherwise keep the default behavior
- [x] 2.2 In `BranchControls.tsx`, focus the edit field when the edit form opens

## 3. Tests, checks and release notes

- [x] 3.1 Test the shortcut: Up in an empty composer opens the edit form of the last user message with the focus in it; it does nothing with text in the composer, during a run, or when the message cannot branch
- [x] 3.2 In `workspaces/aws`: `yarn tsc`, `yarn lint` and `yarn test plugins/aws-genai/src/components` pass, and `yarn build:api-reports:only` shows no change
- [x] 3.3 Screenshot a long conversation on the Assistant page and in the chat modal, in light and dark themes, and check the inset and the blur
- [x] 3.4 Add a `patch` changeset for `@alithya-oss/backstage-plugins-aws-genai`
