# @alithya-oss/backstage-plugins-aws-genai-node

## 0.8.0

### Minor Changes

- 1551bf1: Agent types can continue a conversation from an earlier checkpoint, which enables editing messages and regenerating answers.

### Patch Changes

- Updated dependencies [1551bf1]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.9.0

## 0.7.0

### Minor Changes

- fa01ee1: Agent types can propose follow-up prompts for an answer.

### Patch Changes

- Updated dependencies [fa01ee1]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.8.0

## 0.6.0

### Minor Changes

- 45beb4b: Backend modules can teach the assistant to cite the sources found in the output of their own tools.
- 45beb4b: Agent types can pause a run for approval of a tool call and continue it from the user's answer. The new options and the new method for reading pending approvals are optional, so existing agent types keep working.

### Patch Changes

- Updated dependencies [45beb4b]
- Updated dependencies [45beb4b]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.7.0

## 0.5.1

### Patch Changes

- Updated dependencies [b331965]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.6.0

## 0.5.0

### Minor Changes

- 8d3d365: Agent types receive an optional run context text. This is additive and existing agent types keep working.

### Patch Changes

- Updated dependencies [8d3d365]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.5.0

## 0.4.0

### Minor Changes

- 9350fad: Upgraded to `@langchain/core` 1.x. Breaking change: modules that add custom tools or agent types must also use `@langchain/core` 1.x. Bump the `@langchain/core` dependency of those modules to `^1.5.2` so that only one copy is installed.

## 0.3.0

### Minor Changes

- 69b831f: Agent types can optionally describe their model and check its connection, so the Assistant page can show model status.
- 69b831f: Agent configuration carries the optional filter over the actions registry read from `tools`. The `actions` list is deprecated.

### Patch Changes

- Updated dependencies [69b831f]
- Updated dependencies [69b831f]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.4.0

## 0.2.2

### Patch Changes

- Updated dependencies [3b0af82]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.3.0

## 0.2.1

### Patch Changes

- eafefee: Updated the Backstage dependencies to release 1.57.4.
- Updated dependencies [eafefee]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.2.1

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
