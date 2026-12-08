## 1. Deprecation notice

- [x] 1.1 In `AgentPage.tsx`, render a `warning` `Alert` above the chat history that says the page is deprecated, with a link to the Assistant page of the same agent when `assistantRouteRef` resolves
- [x] 1.2 Test that the notice shows with a link to the Assistant page for the current agent, and without the link when the Assistant page is not mounted

## 2. Documentation

- [x] 2.1 Present the Assistant page as the chat page in `docs/genai/` and the plugin README, mark the historical page as deprecated and add the steps to move to the Assistant page
- [x] 2.2 Replace the screenshots in `docs/genai/images/` with the current Assistant page, chat modal and deprecated page

## 3. Checks and release notes

- [x] 3.1 In `workspaces/aws`: `yarn tsc`, `yarn lint` and `yarn test plugins/aws-genai/src/components` pass, and `yarn build:api-reports:only` shows no change
- [x] 3.2 Add a `patch` changeset for `@alithya-oss/backstage-plugins-aws-genai`
