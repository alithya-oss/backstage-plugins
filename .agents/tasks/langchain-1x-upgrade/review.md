# LangChain/LangGraph 1.x upgrade for the AWS GenAI plugins

Moves the agent module to LangChain/LangGraph 1.x and `@langchain/core` 1.5 in the node and backend plugins. It removes the `better-sqlite3` resolution from #301, because checkpoint-sqlite 1.1.1 now asks for `^12.10.0` itself. The code edits match the design: `prompt` and `checkpointer` options, agent creation in one private method, `model` for OpenAI, tokens read from `msg.text`. `createReactAgent` and `langfuse-langchain` are kept, and no config key changes (decisions 1, 2 and 3). The coder's spikes cover checkpoint resume from 0.x data, `better-sqlite3` on Node 22 and 26, Langfuse events, and structured-tool events.

Watch for: the `@langchain/aws` yarn patch only exists in this workspace, so adopters that type-check with `skipLibCheck: false` can still hit the original error (confirmed, non-blocking). Real Bedrock, OpenAI and Ollama calls and `responseFormat` were not exercised (confirmed, non-blocking).

**Verdict**: APPROVED

## High-level view

The upgrade stays inside the agent module. The node and backend plugins only change the `@langchain/core` range, and their API reports are unchanged. The `better-sqlite3` workaround is gone and `yarn why` shows a single 12.11.1 entry.

`@langchain/aws` 1.5.3 fails `tsc` with `skipLibCheck=false`. The change handles this with a yarn patch declared in workspace `resolutions`. That makes this workspace compile, but it does not travel with the published packages.

Verification is good for static checks, the unit tests with a fake model, checkpoint resume, and Langfuse. The paths that need real credentials or a server are untested: Bedrock profile, OpenAI, Ollama, structured output through `generate()`.

<details>
<summary>Issues (3)</summary>

1. **Patch not shipped to adopters** (confirmed) — the `@langchain/aws` patch lives in workspace `resolutions` and is not published. Adopters with `skipLibCheck: false` may see the `profile` type clash. Mention it in the changeset or README, or track an upstream fix.
2. **Unverified model paths** (confirmed) — Bedrock (SSO profile), OpenAI, Ollama and `responseFormat` in `generate()` were not run. Run them manually before release and say so in the PR description.
3. **Bearer-token precedence rests on code reading** (likely) — the changeset and docs state it as fact. Confirm it with one Bedrock call, or soften the wording.

</details>

<details>
<summary>Details</summary>

### Type patch on @langchain/aws

`ChatBedrockConverse` in 1.5.3 implements an input whose `profile` string clashes with `BaseChatModel.profile`. The patch narrows `implements` to `Omit<ChatBedrockConverseInput, "profile">` in both `.d.ts` and `.d.cts`. Only the declaration files change, so runtime behaviour is unaffected. `resolutions` apply to this workspace's install only. The design did not anticipate the patch. The alternative of relaxing `skipLibCheck` would have meant a tsconfig change, which AGENTS.md forbids, so the patch is a defensible choice. The patch file should be dropped once upstream fixes the types.

### Dev-only openai dependency

`openai` is a devDependency only so `langfuse-langchain`'s `.d.ts` resolves. The workspace has no knip config, so it is not flagged. The reason is recorded in the commit message but not in `package.json`, which is acceptable.

### Prompt trimming extracted to createPromptModifier

The trimming logic now takes `state.messages` and sits in `util/modifier.ts` with its own tests. Logic is unchanged apart from the input shape. `generate()` still builds its agent without a checkpointer and without `prompt`, as before.

### Checks against AGENTS.md

Three changesets use real package names and minor bumps, written for adopters, with migration steps for custom tools. README and `docs/genai/langgraph-agent.md` carry the Node 22 and `@langchain/core` 1.x requirements. The new test files have Apache headers. `config.d.ts`, ESLint, Prettier and tsconfig are untouched. The doc wording "In this release" for the bearer-token note will go stale and could be dropped.

### Test coverage

Added: `ResponseTransformStream`, prompt modifier, and stream/generate through the react agent with a fake model and `MemorySaver`. The 8 `DatabaseSessionStore` testcontainer failures happen on the base as well, per the coder. Not tested: real model providers, `responseFormat`, a real Langfuse server, a full run on Node 22.

</details>

<details>
<summary>File map</summary>

Full diff: `git diff origin/main...HEAD` in `.worktrees/aws-genai-langchain-1x`.

- `.changeset/langchain-1x-*.md` — three minor changesets
- `.yarn/patches/@langchain-aws-npm-1.5.3-*.patch` — type-only patch
- `package.json` — `better-sqlite3` resolution replaced by the patch resolution
- `packages/backend/package.json` — `better-sqlite3` `^12.10.0`
- `plugins/aws-genai-agent-langgraph/*` — dependency bumps, agent code, tests, README
- `plugins/aws-genai-node`, `plugins/aws-genai-backend` — `@langchain/core` `^1.5.2`
- `docs/genai/langgraph-agent.md` — requirements and credential notes
- `yarn.lock` — regenerated

</details>
