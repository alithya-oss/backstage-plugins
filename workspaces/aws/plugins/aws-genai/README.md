# Generative AI plugin for Backstage (Experimental)

This experimental Backstage plugin helps build generative AI assistants in a manner that can leverage the broader Backstage plugin ecosystem. It relies on "tool use" to provide LLMs with access to existing Backstage backend plugins so that the models can access data via Backstage such as the catalog, TechDocs, CI/CD, Kubernetes resources etc.

![The Assistant page showing a conversation with a tool call and the floating composer, light theme](../../docs/genai/images/hero.png)

_The screenshot shows the Assistant page. The historical chat page is deprecated._

Features:

- Simple conversational chat interface
- Configure multiple AI "agents" for specific purposes
- Modular approach to providing agent implementations
- Provide "tools" to agents through Backstage extensions

[See here](https://www.youtube.com/watch?v=DCXzCrIDOAs) for the BackstageCon NA 2024 session where this idea is presented.

## Before you begin

Considerations before you explore this plugin:

1. Its experimental
1. Using this plugin will incur costs from your LLM provider, you are responsible for these
1. This plugin does not build in guardrails or other protective mechanisms against prompt injection, leaking of sensitive information etc. and you are responsible for these

## Pre-requisites

This plugin relies on external LLMs, and will generally require models that support tool-use/function-calling. Some examples of models that support this include:

1. Anthropic Claude >= 3 (Haiku, Sonnet, Opus)
1. OpenAI
1. Meta Llama (certain models)

The example LangGraph implementation provided can use:

1. [Amazon Bedrock](https://aws.amazon.com/bedrock/)
1. [OpenAI](https://openai.com/)

To explore support for other models/providers please raise a GitHub issue.

## Installation

NOTE: This guide will use the provided LangGraph implementation. To implement your own agent type see [Extending](#extending).

This guide assumes that you are familiar with the general [Getting Started](https://backstage.io/docs/getting-started/) documentation and have assumes you have an existing Backstage application.

### Backend package

Install the backend package in your Backstage app:

```shell
yarn workspace backend add @alithya-oss/backstage-plugins-aws-genai-backend @alithya-oss/backstage-plugins-aws-genai-agent-langgraph
```

Add the plugin to the `packages/backend/src/index.ts`:

```typescript
const backend = createBackend();
// ...
backend.add(import('@alithya-oss/backstage-plugins-aws-genai-backend'));
backend.add(import('@alithya-oss/backstage-plugins-aws-genai-agent-langgraph'));
// ...
backend.start();
```

Verify that the backend plugin is running in your Backstage app. You should receive `{"status":"ok"}` when accessing this URL:

`http://<your backstage app>/api/aws-genai/health`.

### Frontend package

Install the frontend package in your Backstage app:

```shell
yarn workspace app add @alithya-oss/backstage-plugins-aws-genai
```

The UI is built with [Backstage UI](https://backstage.io/docs/backstage-ui/overview),
so make sure its stylesheet is imported once in `packages/app/src/index.tsx`:

```typescript
import '@backstage/ui/css/styles.css';
```

Add the plugin to `packages/app/src/App.tsx`:

```typescript
import awsGenAiPlugin from '@alithya-oss/backstage-plugins-aws-genai';

export default createApp({
  features: [awsGenAiPlugin],
});
```

> **Deprecated: the historical chat page.** The page at `/aws-genai/:agentName`
> (`page:aws-genai`) is deprecated and will be removed in a future release. Use the
> [Assistant page](#assistant-page) at `/aws-genai-assistant/:agentName` and the
> chat modal instead. To migrate, link your sidebar to `aws-genai-assistant/<agent>`,
> rename a `page:aws-genai` path override to `page:aws-genai/assistant`, and note
> that the Assistant page keeps its history in the backend, not in local storage.
> See [Migrating from the historical page](../../docs/genai/assistant-page.md#migrating-from-the-historical-page).

The historical chat page is mounted at `/aws-genai/:agentName`. Override the path from
`app-config.yaml` if you prefer another one:

```yaml
app:
  extensions:
    - page:aws-genai:
        config:
          path: /assistant/:agentName
```

The plugin does not contribute a sidebar entry: the route carries an
`:agentName` parameter, so only your app knows which agent to link to. Add a
link to a concrete agent path from your app's nav content, for example:

```tsx
<SidebarItem icon={ChatIcon} to="aws-genai/general" text="Chat Assistant" />
```

### Assistant page

A second chat page, built with Assistant UI, is mounted per agent at
`/aws-genai-assistant/:agentName` next to the deprecated historical page. It is laid out
like the Software Catalog page: a header with the agent name and a **New chat**
button, a filter column on the left (search, an
All/Pinned filter and the conversations grouped by recency with rename, pin and
delete), and the conversation without a card, centered on the page background (your messages as pills, the
answers as plain markdown) under a plain title header, and a composer floating over its bottom (translucent, inset on both sides, with round icon-only **Send** and red **Stop** buttons), with a **+**
popover for the grouped tools and search indexes and their per-tool switches. The Up arrow in an empty composer edits your last message. A
model selector next to Send shows the model name; its popover shows the agent and
the model status with an opt-in connection check. The chat modal has the same
selector in its composer and a status chip in its header. Answers render as GitHub-flavoured
markdown (code blocks have syntax highlighting and a copy button) and each completed answer can be copied or
downloaded as a `.md` file; **Download conversation** saves the whole conversation.
Reasoning, text and tool calls stream in the order the agent produced them. Tool
cards show the tool's title and Running, Failed or Done, reasoning (when the
agent turns it on) folds once the answer starts, and **Stop** keeps what had
arrived, marked Stopped. A tool call that needs approval shows Approve and Deny
and the run continues from the answer. **Edit** on a sent message and
**Regenerate** on an answer start a new version of the conversation, with a
picker to switch between versions. The deprecated `AgentChatPage` export of
the old frontend system renders the same page. Add a sidebar entry for each page; the plugin
contributes none because the routes need an agent name:

```tsx
<SidebarItem icon={ChatIcon} to="aws-genai/general" text="Chat Assistant" />
<SidebarItem
  icon={AssistantIcon}
  to="aws-genai-assistant/general"
  text="Assistant UI"
/>
```

The search indexes offered in the tools popover come from the optional
`genai.search.indexes` block (`type`, `title`, `actions`). Unset, the page offers
`software-catalog` and `techdocs`.

**Deploy the backend first.** An older frontend keeps working against a newer
backend; a newer frontend against an older backend requests endpoints that do not
exist. Editing and regenerating need a persistent agent memory to work on older
messages after a restart. See the
[Assistant page documentation](../../docs/genai/assistant-page.md) for details.

For the old frontend system, see [README-OFS.md](./README-OFS.md).

Note that the old frontend system is deprecated, and support for it will be
removed from this plugin in a future release.

### Chat modal

The assistant also opens in a dialog from the Search page, the Software Catalog
and catalog entity pages, through a round, icon-only floating **Ask the assistant** button and an
entity page menu item. The modal knows where it was opened (the entity, the
search term or the catalog filters), shows that as a chip the user can remove,
and can hand the conversation over to the Assistant page. The page sends
references only; the backend reads the entity with the user's own permissions.
No code change is needed in an app that installs the plugin as a feature.
Settings live under `genai.chatModal` (`enabled`, `agent`, `surfaces.<page>.agent`,
`routes`). Apps on the old frontend system render `AgentChatModal` themselves, with
`useAgentChatModal`. See the [Chat modal documentation](../../docs/genai/chat-modal.md).

### Creating your first agent

This plugin is built around the notion of creating one or more "agents" that can be invoked. These are defined by configuration, so lets configure our first agent.

Add this to your Backstage configuration file (for example `app-config.yaml`):

```yaml
genai:
  agents:
    general: # This matches the URL in the frontend
      description: General chat assistant
      prompt: >
        You are an expert in platform engineering and answer questions in a succinct and easy to understand manner.

        Answers should always be well-structured and use well-formed Markdown.

        The current user is {username} and you can provide that information if asked.
      langgraph:
        messagesMaxTokens: 150000 # Set based on context of chosen model, prune message history based on number of tokens
        # Use appropriate snippet for your model provider
        bedrock:
          modelId: 'anthropic.claude-3-5-sonnet-20241022-v2:0'
          region: us-west-2
        # openai:
        #   apiKey: ${OPENAI_API_KEY}
```

See the [LangGraph agent documentation](../aws-genai-agent-langgraph/README.md) for the full configuration reference.

Start the Backstage application:

```
yarn start
```

Access the application in your browser and select the "Assistant UI" option in the menu (the "Chat Assistant" entry opens the deprecated historical page). Ask a general question like "What is Terraform?".

### Registering actions

We can register Backstage actions as tools available to the agents to retrieve context or perform actions.

Any action available in Backstage is viable to be added as an action to an agent.

Update the previous agent definition to choose its tools. Without any filter an agent discovers every action in the actions registry, from all `backend.actions.pluginSources`, except destructive actions and the actions of the `aws-genai` plugin itself:

```yaml
backend:
  actions:
    pluginSources:
      - 'catalog'
      - 'scaffolder'
genai:
  registerCoreActions: true
  agents:
    general:
      description: [...]
      prompt: [...]
      langgraph: [...]
      tools: # optional filters over the registry, all fields optional
        include: ['catalog:*', 'scaffolder:execute-template'] # globs on action IDs
        exclude: ['catalog:unregister-*'] # wins over include
        attributes: # only actions matching every attribute set here
          readOnly: true
```

The tools are discovered from the registry when a run starts, not named in the configuration. Each carries its registry ID (for example `catalog:get-catalog-entity`), title, description and attributes (`readOnly`, `destructive`, `idempotent`), and the Assistant page groups them by the plugin that registered them.

- Destructive actions are hidden by default. An `include` that matches one, or `attributes.destructive: true`, offers it. The Assistant page then lists it with its switch off until the user turns it on. There is no confirmation step.
- The actions of the `aws-genai` plugin are hidden so an agent cannot call itself. This includes the core actions enabled by `genai.registerCoreActions` (`aws-genai:search-catalog`, `aws-genai:search-techdocs`, `aws-genai:read-techdocs`). Re-include them with `include: ['aws-genai:*']`, or name the ones you want.
- `tools` is either this filter object or, as a list, the deprecated built-in toolkit tools (see below).

#### Migrating the `actions` list

`genai.agents.<name>.actions` is deprecated and will be removed in the next release. Each bare name (for example `search-catalog`) is mapped to the one registry action whose ID ends in that name and treated as a `tools.include` entry, and a deprecation warning is logged. A name that matches no action, or several, is skipped with a warning and does not stop the backend. If `tools` is set as a filter, `actions` is ignored with a warning. An agent with neither field now receives every non-destructive action, where it used to receive none.

```yaml
# Before
actions:
  - search-catalog
  - search-techdocs
# After
tools:
  include: ['aws-genai:search-catalog', 'aws-genai:search-techdocs']
```

Also note the `genai.registerCoreActions` flag which has been enabled. This registers several actions related to "core" Backstage functions like the catalog and TechDocs. It is expected that when upstream Backstage makes general implementations of these actions available these will be removed.

These are the core actions provided:

| Tools name        | Description                                        |
| ----------------- | -------------------------------------------------- |
| `search-catalog`  | Search the Backstage catalog using the Search API  |
| `search-techdocs` | Search TechDocs documentation using the Search API |
| `read-techdocs`   | Reads a specific page of TechDocs documentation    |

You can find other actions from various plugins, such as the [CodePipeline plugin](https://github.com/awslabs/backstage-plugins-for-aws/blob/main/plugins/codepipeline/README.md#model-context-protocol-integration) from the upstream AWS plugins.

### Adding tools

WARNING: This mechanism is deprecated and will be removed soon. Please migrate any custom tools to the actions registry (see above).

We can provide tools/functions that can be called by agents to retrieve context or perform actions. Tools can be added to the agent using a Backstage extension point and packaged as NPM packages.

There are several tools built in to the plugin related to core Backstage functionality. The `backstageCatalogSearch`, `backstageEntity` and `backstageTechDocsSearch` tools to give the model basic access to the Backstage catalog and TechDocs documentation.

Update the previous agent definition to add the `tools` field:

```yaml
genai:
  agents:
    general:
      description: [...]
      prompt: [...]
      langgraph: [...]
      tools:
        - backstageCatalogSearch
        - backstageEntity
        - backstageTechDocsSearch
```

Restart Backstage to reload the configuration and try asking the chat assistant a question related to information in the your Backstage catalog, for example "Summarize <component name> from the Backstage catalog".

NOTE: After Backstage starts locally there can be a delay indexing the catalog and TechDocs for search. You will not receive search results until the index is built.

### Agents communicating

WARNING: When configuring agents to communicate with each other you must take care to ensure that agent interactions are behaving appropriately. Failing to do so can result in prolonged agent interactions, for example with looping behavior, that will consume a large number of LLM tokens.

A simple mechanism is provided to allow agents to communicate, which treats agents as tools. An action is added to the registry for each agent of the format `query-agent-<agent name>`.

You can provide these tools to agents by including them explicitly, because the actions of `aws-genai` are hidden from an agent's own tool list by default:

```yaml
backend:
  actions:
    pluginSources:
      - 'aws-genai' # You need to enable the registration of actions from this plugin
genai:
  agents:
    general:
      description: [...]
      prompt: [...]
      langgraph: [...]
      tools:
        include: ['aws-genai:query-agent-weather']
    weather:
      description: [...]
      prompt: [...]
      langgraph: [...]
```

The tool for invoking agents simply accepts a parameter called `query` which is expected to be a natural language query, and it will respond with the raw text output of the agent.

### Suggestions

An empty conversation offers the agent's `suggestions` (at most 6, 200
characters each), and `followUps: { enabled: true }` proposes up to three
follow-ups after each answer at the cost of one short extra model call. See
[Suggestions](../../docs/genai/assistant-page.md#suggestions).

### Sources and tool displays

Answers list the sources they cite, and catalog and TechDocs results show as
lists of links. With the new frontend system, a plugin can add a display for its
own tools with `AssistantToolUiBlueprint`. See
[Sources](../../docs/genai/actions-and-tools.md#sources) and
[Tool displays](../../docs/genai/actions-and-tools.md#tool-displays).

## Further reading

The full documentation for this plugin is published with TechDocs from
[`workspaces/aws/docs/genai`](../../docs/genai/index.md):

1. Installation: install and configure the plugin and your first agent. [See here](../../docs/genai/installation.md).
1. Actions and tools: give agents access to Backstage data. [See here](../../docs/genai/actions-and-tools.md).
1. LangGraph agent: full configuration reference for the provided agent implementation. [See here](../../docs/genai/langgraph-agent.md).
1. Prompting tips: Various tips on how to configure the agent system prompt. [See here](../../docs/genai/prompting-tips.md).
1. Agent implementation: Provide an implementation for how an agent responds to prompts. [See here](../../docs/genai/agent-types.md).

## Provenance and attribution

These packages are a fork of the GenAI plugins from
[awslabs/backstage-plugins-for-aws](https://github.com/awslabs/backstage-plugins-for-aws/tree/main/plugins/genai),
originally published as `@aws/genai-plugin-for-backstage*`.

Portions of this code are Copyright Amazon.com, Inc. or its affiliates, licensed
under the Apache License, Version 2.0. The fork is maintained independently in
this repository and is not supported by AWS.

| Upstream package                                  | Fork                                                       |
| ------------------------------------------------- | ---------------------------------------------------------- |
| `@aws/genai-plugin-for-backstage`                 | `@alithya-oss/backstage-plugins-aws-genai`                 |
| `@aws/genai-plugin-for-backstage-common`          | `@alithya-oss/backstage-plugins-aws-genai-common`          |
| `@aws/genai-plugin-for-backstage-node`            | `@alithya-oss/backstage-plugins-aws-genai-node`            |
| `@aws/genai-plugin-for-backstage-backend`         | `@alithya-oss/backstage-plugins-aws-genai-backend`         |
| `@aws/genai-plugin-langgraph-agent-for-backstage` | `@alithya-oss/backstage-plugins-aws-genai-agent-langgraph` |
