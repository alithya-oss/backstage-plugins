# @alithya-oss/backstage-plugins-aws-genai-agent-langgraph

## 0.10.0

### Minor Changes

- 1551bf1: The LangGraph agent can continue a conversation from an earlier point, which lets users edit a message or regenerate an answer. Use the `backstage` memory with PostgreSQL to keep this working on older messages after a restart.

### Patch Changes

- Updated dependencies [1551bf1]
- Updated dependencies [1551bf1]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.9.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.8.0

## 0.9.0

### Minor Changes

- fa01ee1: The LangGraph agent can propose follow-up prompts after an answer, using the agent's model or another model of the same provider.

### Patch Changes

- Updated dependencies [fa01ee1]
- Updated dependencies [fa01ee1]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.8.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.7.0

## 0.8.0

### Minor Changes

- 45beb4b: An agent can ask the user to approve a tool call before it runs. Set `tools.approval` to name the actions that ask; destructive actions that an agent opts in now ask by default, and `destructive: skip` turns that off. Calls without a user to ask, such as from another agent, are refused.

### Patch Changes

- Updated dependencies [45beb4b]
- Updated dependencies [45beb4b]
- Updated dependencies [45beb4b]
- Updated dependencies [45beb4b]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.7.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.6.0

## 0.7.0

### Minor Changes

- b331965: Tool calls now report their result, and a failing tool returns its error to the model instead of ending the run. A new opt-in `reasoning` setting per agent shows the model's reasoning for Claude on Amazon Bedrock, OpenAI reasoning models and Ollama; unsupported combinations are rejected at startup. Conversation trimming no longer fails on reasoning or tool content.

### Patch Changes

- Updated dependencies [b331965]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.6.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.5.1

## 0.6.0

### Minor Changes

- 8d3d365: The agent shows the page context to the model for one run only and does not save it in the conversation. No breaking changes.

### Patch Changes

- Updated dependencies [8d3d365]
- Updated dependencies [8d3d365]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.5.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.5.0

## 0.5.0

### Minor Changes

- 9350fad: Upgraded to LangChain.js 1.x and LangGraph.js 1.x. No configuration changes are needed.

  Breaking changes for adopters:

  - Node.js 22 or later is required because the OpenAI client requires it.
  - Custom tools passed to this agent must be created with `@langchain/core` 1.x.
  - When using the Bedrock `profile` option, a bearer token set in the environment (`AWS_BEARER_TOKEN_BEDROCK`, or `BEDROCK_AWS_ACCESS_KEY_ID` with `BEDROCK_AWS_SECRET_ACCESS_KEY`) now takes precedence over the profile.

  Streamed answers from models that return structured content now show their text instead of `[object Object]`.

### Patch Changes

- Updated dependencies [9350fad]
  - @alithya-oss/backstage-plugins-aws-genai-node@0.4.0

## 0.4.0

### Minor Changes

- 69b831f: The LangGraph agent now reports its model (provider, model ID, region or base URL) and supports an on-demand connection check for Ollama and OpenAI. Credentials and profile names are never reported.

### Patch Changes

- Updated dependencies [69b831f]
- Updated dependencies [69b831f]
- Updated dependencies [69b831f]
- Updated dependencies [69b831f]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.4.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.3.0

## 0.3.0

### Minor Changes

- a6d2f50: Added the optional `bedrock.profile` setting to choose the AWS CLI profile used to authenticate Bedrock requests. Profiles using SSO, `credential_process` or static keys are supported. When unset, the default AWS SDK credential chain is used as before.

## 0.2.2

### Patch Changes

- Updated dependencies [3b0af82]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.3.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.2.2

## 0.2.1

### Patch Changes

- eafefee: Updated the Backstage dependencies to release 1.57.4.
- Updated dependencies [eafefee]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.2.1
  - @alithya-oss/backstage-plugins-aws-genai-node@0.2.1

## 0.2.0

### Minor Changes

- 3a9791d: Introduce the AWS Generative AI plugins, a fork of the `@aws/genai-plugin-for-backstage` packages from [awslabs/backstage-plugins-for-aws](https://github.com/awslabs/backstage-plugins-for-aws/tree/main/plugins/genai).

  The plugins let you build conversational AI assistants inside Backstage, backed by configurable agents that can call Backstage backend plugins as tools. A LangGraph agent implementation supporting Amazon Bedrock, OpenAI and Ollama is included.

  Adopters coming from the upstream packages should update their imports:

  - `@aws/genai-plugin-for-backstage` → `@alithya-oss/backstage-plugins-aws-genai`
  - `@aws/genai-plugin-for-backstage-common` → `@alithya-oss/backstage-plugins-aws-genai-common`
  - `@aws/genai-plugin-for-backstage-node` → `@alithya-oss/backstage-plugins-aws-genai-node`
  - `@aws/genai-plugin-for-backstage-backend` → `@alithya-oss/backstage-plugins-aws-genai-backend`
  - `@aws/genai-plugin-langgraph-agent-for-backstage` → `@alithya-oss/backstage-plugins-aws-genai-agent-langgraph`

  Configuration keys, the `genai` plugin ID and the public API are unchanged.

### Patch Changes

- Updated dependencies [3a9791d]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.2.0
  - @alithya-oss/backstage-plugins-aws-genai-node@0.2.0
