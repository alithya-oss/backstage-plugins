# @alithya-oss/backstage-plugins-aws-genai

## 0.9.2

### Patch Changes

- 2eb04aa: The historical chat page at `/aws-genai/:agentName` is deprecated and shows a notice with a link to the Assistant page of the same agent. It still works and will be removed in a future release. Point your sidebar entry at `aws-genai-assistant/<agent>`, and switch the old page off with `page:aws-genai: false` under `app.extensions`. Tests that snapshot the old page will see the new notice.

## 0.9.1

### Patch Changes

- 41c780b: The composer of the Assistant page and the chat modal is now slightly narrower than the conversation and translucent, so the conversation stays visible, blurred, behind it. Pressing the Up arrow in an empty composer opens your last message for editing.
- 41c780b: The chat modal's floating button, and the composer's Send and Stop buttons, are now round icon-only buttons. Send shows an up arrow, and the button that stops a running answer shows a red stop icon. That button is now labelled "Stop" instead of "Cancel", so end-to-end tests that look it up by the name "Cancel" need to use "Stop".

## 0.9.0

### Minor Changes

- 1551bf1: The Assistant page and chat modal let you edit a sent message or regenerate an answer, with a picker to switch between the versions. A conversation reopens on the version you left it on. Deploy the backend first.

### Patch Changes

- Updated dependencies [1551bf1]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.9.0

## 0.8.0

### Minor Changes

- fa01ee1: The Assistant page and chat modal offer the agent's suggestions in an empty conversation and its follow-ups after each answer. Deploy the backend first.

### Patch Changes

- Updated dependencies [fa01ee1]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.8.0

## 0.7.0

### Minor Changes

- 45beb4b: The Assistant page and chat modal list the sources an answer cites and show catalog and TechDocs tool results as lists of links. Plugins can add their own tool displays with the new assistant tool UI extension blueprint. Deploy the backend first.
- 45beb4b: The Assistant page and chat modal show a tool call that needs approval with its arguments, Approve and Deny, and continue the run from the answer. Cancel while waiting denies the call. Expired requests and requests that can no longer be resumed say so. Deploy the backend first.

### Patch Changes

- Updated dependencies [45beb4b]
- Updated dependencies [45beb4b]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.7.0

## 0.6.0

### Minor Changes

- b331965: The Assistant page and chat modal show reasoning, text and tool calls in the order they arrive, with a collapsible reasoning block, tool titles and Running, Failed or Done states. Streaming re-renders once per frame. Cancel keeps the partial answer, marked Stopped, and an answer whose connection dropped is marked interrupted. Deploy the backend first.

### Patch Changes

- Updated dependencies [b331965]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.6.0

## 0.5.2

### Patch Changes

- 1bac0bf: Assistant answers render as formatted markdown with syntax-highlighted code blocks and a copy button on each. Each completed answer can be copied or downloaded as a Markdown file, and the whole conversation can be downloaded from its title header.

## 0.5.1

### Patch Changes

- dc06d4b: The model selector moved from the Assistant page's filter column into the prompt box, next to Send, and now also shows the agent. The chat modal gets the same selector and shows the model status in its header.

## 0.5.0

### Minor Changes

- 8d3d365: Added a chat modal that opens from the Search page, the Software Catalog and catalog entity pages, with the entity, search term or filters as removable context. It can be configured under `genai.chatModal`, hands the conversation over to the Assistant page, and is available to the old frontend system as `AgentChatModal`. The Assistant page now opens a conversation from a link. No breaking changes and no configuration is required.

### Patch Changes

- Updated dependencies [8d3d365]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.5.0

## 0.4.0

### Minor Changes

- 69b831f: The Assistant page follows the look of the Software Catalog page: a header with a New chat button, a filter column with the agent, the model, search and the conversation history grouped by recency, and the conversation on the page background, with a title header and a floating composer, without a card. The deprecated `AgentChatPage` export shows this page too. The old Status and History panel is gone.
- 69b831f: The Assistant page side panel has a New chat button and Status and History tabs. Status shows the model in use with an optional connection check, and groups tools into expandable lists with enabled counts and per-tool switches. History groups conversations by recency and lets you rename, pin and delete them.
- 69b831f: The Assistant tools popover lists the tools discovered from the actions registry, grouped by source plugin, with each tool's ID, description and attributes. Destructive tools start switched off.

### Patch Changes

- Updated dependencies [69b831f]
- Updated dependencies [69b831f]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.4.0

## 0.3.1

### Patch Changes

- af1c7a2: Add the conversation surface of the Assistant UI page: composer, thread, markdown replies, a single catch-all tool invocation renderer and run failures shown as page state above the composer.
- f006dfb: Add a side panel to the Assistant UI page. It switches the agent's tools and search indexes on or off for the next run, lists the user's recent conversations newest first, opens one or starts a new one, and collapses behind a toggle on narrow screens.
- 6808b64: Add the streaming client reads (tools, search indexes, conversations) and the Assistant UI `ExternalStoreAdapter` state layer behind the new assistant page. Existing `AgentApi` methods are unchanged.
- Updated dependencies [3b0af82]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.3.0

## 0.3.0

### Minor Changes

- 13d15c0: Migrated the GenAI frontend plugin to Backstage UI (BUI) and the new frontend system.

  The chat UI no longer depends on `@backstage/core-components`, `@material-ui/core` or
  `@material-ui/icons`. Layout, cards, buttons, dialog and accordion now come from
  `@backstage/ui`, styling moved from `makeStyles` to CSS modules using BUI design
  tokens, and icons come from `@remixicon/react`. Markdown rendering, previously
  provided by core components, is now a plugin-local component built on
  `react-markdown` with GitHub flavored markdown.

  The new frontend system plugin is the **default export** of the package entry point:

  ```typescript
  import awsGenAiPlugin from '@alithya-oss/backstage-plugins-aws-genai';

  export default createApp({ features: [awsGenAiPlugin] });
  ```

  It contributes the agent API and a chat page mounted at `/aws-genai/:agentName`,
  overridable through `app.extensions` config.

  Old frontend system support is unchanged and still available from the same entry
  point through its named exports, which are now marked deprecated:
  `awsGenAiPlugin`, `AgentChatPage` and `AgentPageProps`. Existing apps keep working
  without any change. See `README-OFS.md` for the old frontend system instructions.
  Support for the old frontend system will be removed in a future release.

  Apps must import the Backstage UI stylesheet once, for example in
  `packages/app/src/index.tsx`:

  ```typescript
  import '@backstage/ui/css/styles.css';
  ```

### Patch Changes

- eafefee: Updated the Backstage dependencies to release 1.57.4.
- 13d15c0: Load `eventsource-parser/stream` lazily in `AgentApiClient`.

  The module body of `eventsource-parser/stream` subclasses `TransformStream` while
  it evaluates, so a static import made that browser-only global a load-time
  requirement of the whole plugin. Any app installing the plugin then failed to
  render in a jsdom test with `ReferenceError: TransformStream is not defined`,
  even when it never opened the chat page, and had to polyfill the global in its
  own `setupTests`.

  The import now happens inside `chatSync`, where streaming actually starts. No
  API change and no polyfill needed by consumers.

- Updated dependencies [eafefee]
  - @alithya-oss/backstage-plugins-aws-genai-common@0.2.1

## 0.2.1

### Patch Changes

- c6963c6: Moved the GenAI plugin documentation to `docs/genai` and made it available as a TechDocs site. The README now links to the full documentation set.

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
