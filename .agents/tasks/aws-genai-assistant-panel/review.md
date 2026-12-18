# Assistant panel: grouped tools, Gemini-style history and model status

The side panel gains a New chat button and Status/History tabs. Status shows the configured model with an opt-in "Check connection" and lists tools in expandable groups with "n tools · n of m enabled" counts and per-tool switches. History groups chats as Pinned, Today, Yesterday, Previous 7 days, Earlier, with rename, pin, confirmed delete and resume. The backend adds a `pinned` migration, PATCH/DELETE conversation routes, model status and check routes, and peer agents in the tool list. Decisions D1=A, D2=A, D3=A, D4=A (Bedrock config-only) from plan.md are followed.

Watch for: the 8 Postgres `SessionsStore` tests could not run locally (possible, covered by CI with Docker; SQLite variants pass). PATCH applies rename then pin non-atomically (confirmed, minor).

**Verdict**: APPROVED

## High-level view

Tools, history and status all extend what existed. Tool switches stay per next run and peer agents join as a second group. History reuses `chat_sessions` with one new column, and all mutations are scoped by agent and principal with 404 when not owned.

Model status is built in the LangGraph agent type from parsed config, so the backend never reads provider settings. Only provider, model ID, region or a sanitized base URL leave the backend. The live probe only runs on button click (Ollama `/api/tags`, OpenAI `/models`), with a 5 s timeout and a 30 s cache. Bedrock reports "configured" only, so no tokens are spent.

<details>
<summary>Issues (2)</summary>

1. **Postgres store tests unrun locally** (possible) — pin/rename/delete store tests on Postgres were not executed (no Docker). Confirm they pass in CI.
2. **Non-atomic PATCH** (confirmed) — a request with both title and pinned renames first, then may 404 on pin. Low impact since both target the same owned row; optionally combine into one store update.

</details>

<details>
<summary>Details</summary>

## Secrets stay in the backend

`describeModel` returns bedrock `{modelId, region}`, openai `{modelName, sanitized baseUrl}`, ollama `{model, sanitized baseUrl}`. `sanitizeBaseUrl` drops userinfo, query and fragment. `checkModel` sends the OpenAI key only to the configured endpoint, and failure messages are generic (status code or "did not answer"). Tests assert that `sk-secret`, URL userinfo/token and the Bedrock profile never appear in the output, including on failure. The Bedrock profile from #296 is never returned. The check cache is per agent and shared across users, which is acceptable because the result carries no user data.

## Schema and ownership

`20260901_conversation_pinned.js` adds a non-null boolean defaulting to false, with a working `down`, and sorts after the existing migrations. Delete is a hard delete, documented in the changeset and docs. Title validation (trim, 1..MAX_TITLE_LENGTH by code points) returns 400.

## Verification evidence

FEAT-001 and FEAT-002 and the commit messages record: tsc and lint clean, frontend 45/45, backend all pass except the Docker-dependent Postgres cases, langgraph 3/3 with `--experimental-vm-modules`. API reports were regenerated for backend, common and node, and unrelated ordering churn was reverted.

## Housekeeping

All new TS/TSX/JS files carry Apache 2.0 headers. There are five minor changesets in adopter wording, and the backend one mentions the migration. Docs and READMEs are updated. All four commits have Signed-off-by, and one is a `wip` commit that squash merge absorbs. No `app-config.local.yaml` or codegraph files are in the diff. OpenSpec tasks are ticked and not archived, as planned.

</details>

<details>
<summary>File map</summary>

Common/node types, langgraph model description, backend store, service, router and migration, frontend API client, SidePanel and four new panel components, docs, READMEs, changesets, API reports, openspec change. Full diff: `git diff origin/main...HEAD`.

</details>
