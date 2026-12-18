## Hey, I just made a Pull Request!

<!-- Please describe what you added, and add a screenshot if possible.
     That makes it easier to understand the change so we can :shipit: faster. -->

Extends the AWS GenAI Assistant side panel with a **New chat** button and two tabs:

- **Status**: a model card (provider, model ID, region or base URL, optional "Check connection" for OpenAI and Ollama; Bedrock is shown from config only, and credentials or profile names are never sent to the browser), and the agent's tools grouped into actions and peer agents, expandable, with "n of m enabled" counts and per-chat switches.
- **History**: Gemini-style conversation history grouped into Pinned, Today, Yesterday, Previous 7 days and Earlier, with rename, pin and delete. Adds a migration on the `chat_sessions` table.

Tracked as the OpenSpec change `add-aws-genai-assistant-tools-history-status` (not archived yet).

Testing: `yarn tsc`, lint and API reports pass; frontend tests 45/45; backend and LangGraph tests pass on SQLite. The Postgres `SessionsStore` cases need Docker and were not run locally, so CI is the first run of the migration on Postgres. Not yet checked manually in the browser.

#### :heavy_check_mark: Checklist

<!--- Please include the following in your Pull Request when applicable: -->

- [x] A changeset describing the change and affected packages. ([more info](https://github.com/backstage/backstage/blob/master/CONTRIBUTING.md#creating-changesets))
- [x] Added or updated documentation
- [x] Tests for new functionality and regression tests for bug fixes
- [ ] Screenshots attached (for UI changes)
- [x] All your commits have a `Signed-off-by` line in the message. ([more info](https://github.com/backstage/backstage/blob/master/CONTRIBUTING.md#developer-certificate-of-origin))
