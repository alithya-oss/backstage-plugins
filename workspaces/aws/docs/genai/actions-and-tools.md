# Actions and tools

## Registering actions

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

## Web search

Two backend modules register a web search action that agents can opt into. Both
return titles, URLs and text extracts, tell the model to treat the results as
untrusted, and register nothing until they are configured.

| Module                                                                         | Action                           | Configuration                                                                                                                                                      |
| ------------------------------------------------------------------------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@alithya-oss/backstage-plugins-aws-genai-backend-module-brave-search`         | `aws-genai:brave-web-search`     | `genai.braveSearch.apiKey`, a [Brave Search API](https://brave.com/search/api/) key                                                                                |
| `@alithya-oss/backstage-plugins-aws-genai-backend-module-agentcore-web-search` | `aws-genai:agentcore-web-search` | `genai.agentcoreWebSearch.region`. Credentials come from the `aws` section through `@backstage/integration-aws-node`, and need `bedrock-agentcore:InvokeWebSearch` |

```ts
backend.add(
  import(
    '@alithya-oss/backstage-plugins-aws-genai-backend-module-brave-search'
  ),
);
```

```yaml
genai:
  braveSearch:
    apiKey: ${BRAVE_API_KEY}
  agents:
    general:
      tools:
        include:
          - 'aws-genai:brave-web-search'
```

Actions of the `aws-genai` plugin are withheld from agents unless `tools.include`
names them, so each agent opts in. The AgentCore Web Search API is only offered in
some AWS Regions, which is why it has its own `region` setting. See each module's
README for the full configuration.

## Adding tools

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

## Agents communicating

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

## Approving tool calls

An agent can ask the user before it runs a tool. A call that needs approval
stops the run before anything happens. The Assistant page and the chat modal
show the call with its arguments and **Approve** and **Deny**, and the run
continues once every pending call is answered. The LangGraph and Strands agent
types support it. For the Strands agent, the `approval` block goes under
`strands` (see [Strands agent](strands-agent.md#approval-and-branches)).

```yaml
genai:
  agents:
    default:
      tools:
        include: ['scaffolder:*']
        approval:
          required: ['scaffolder:*'] # Globs on action IDs that always ask
          destructive: require # require (default) asks for destructive actions, skip does not
          timeoutMinutes: 30 # How long a request stays valid
```

- Without an `approval` block, a destructive action that `tools.include` opts in
  asks for approval, and read-only actions never do. Set `destructive: skip` to
  run destructive actions without asking.
- Tools of peer agents never ask. Their calls run through `generate`, which has no
  user.
- A request that nobody answers within `timeoutMinutes` counts as denied: the
  card shows **Expired** and the model is told the action was not run. A message
  sent through the API while a request is pending denies it the same way. The
  page does not allow that: it waits for an answer or **Cancel**.
- Approving never replaces a permission check. The run that continues uses the
  credentials of the user who answered, and the actions registry still refuses an
  action that user may not run.
- The arguments shown are the ones the model chose. They cannot be edited.
- A run needs a signed-in user and a client that asks for approvals. For a service
  principal, or a client that predates approvals, a call that needs approval is
  refused and the model receives the refusal as an error.
- The conversation waits in the agent's checkpoint. With the in-memory
  checkpointer, or the SQLite one, a restart drops it, and the card shows **Can no
  longer be approved**.

Requests, decisions and the execution of approved calls are logged with the user,
agent, conversation, action, approval id and decision. Tool arguments appear at
`debug` level only. The backend also records each decision with the `auditor`
service as `tool-approval`.

## Sources

An answer lists the sources it drew on in a **Sources** list under the text:
numbered, with the type of source and a link. A page cited twice is listed once.
The Assistant page and the chat modal show it.

The backend finds sources in the output of tool calls with extractors. Built in:

| Tool                             | Source                    |
| -------------------------------- | ------------------------- |
| `aws-genai:search-techdocs`      | each TechDocs page found  |
| `aws-genai:read-techdocs`        | the TechDocs page read    |
| `aws-genai:search-catalog`       | each catalog entity found |
| `catalog:get-catalog-entity`     | the entity                |
| `catalog:query-catalog-entities` | each entity in the result |

Nothing else is mined: a URL in the text of a tool's output is not a source. An
extractor reads the whole output of the call, before it is cut to
`genai.chat.maxToolOutputBytes`. A source is stored with the conversation, so it
shows again when the conversation is reopened. Links are made only for `http(s)`
addresses and paths of the Backstage app. An entity opens its catalog page when
the catalog plugin is installed. Anything else shows as text.

### Writing an extractor

Add extractors from a backend module with the
`genaiSourceExtractorsExtensionPoint` of `@alithya-oss/backstage-plugins-aws-genai-node`:

```ts
import { createBackendModule } from '@backstage/backend-plugin-api';
import { genaiSourceExtractorsExtensionPoint } from '@alithya-oss/backstage-plugins-aws-genai-node';

export const mySources = createBackendModule({
  pluginId: 'aws-genai',
  moduleId: 'my-sources',
  register(env) {
    env.registerInit({
      deps: { sources: genaiSourceExtractorsExtensionPoint },
      async init({ sources }) {
        sources.addSourceExtractors({
          tools: ['my-plugin:search-*'], // Globs on action IDs
          extract: ({ output }) =>
            (output as { hits: { url: string; title: string }[] }).hits.map(
              hit => ({ kind: 'web', title: hit.title, url: hit.url }),
            ),
        });
      },
    });
  },
});
```

`extract` gets the tool's name, its action ID when known, and the parsed
arguments and output of a call that succeeded. It returns the sources, each with
a `kind`, a `title` and optionally a `url`, an `entityRef` and a `snippet`. At
most 10 sources are kept per call and 50 per answer. An extractor that throws is
logged at `warn` and finds nothing: a run never fails because of its sources.

## Tool displays

A tool call is shown as a generic card with its arguments and result. Some
results have a better display. The Assistant page and the chat modal show the
result of these tools as a view of its own:

- `catalog:get-catalog-entity` and `catalog:query-catalog-entities`: a list of
  links to the entities, with their kind and description.
- `aws-genai:search-techdocs`: a list of links to the pages found, with an excerpt.

A call that is running, failed or waits for approval, and a result that is not in
the shape a view reads, keep the generic card. So does a view that fails to load
or throws.

### Writing a tool display

With the new frontend system, a plugin adds a display with
`AssistantToolUiBlueprint` from `@alithya-oss/backstage-plugins-aws-genai`:

```tsx
import { AssistantToolUiBlueprint } from '@alithya-oss/backstage-plugins-aws-genai';

export const searchHitsToolUi = AssistantToolUiBlueprint.make({
  name: 'my-search-hits',
  params: {
    tools: ['my-plugin:search-*'], // Globs on action IDs
    component: () => import('./SearchHits').then(m => m.SearchHits),
  },
});
```

The component receives the properties of an assistant-ui tool call: `toolName`,
`args`, `argsText`, `result` (usually JSON text) and `isError`. Parse the result
defensively and throw when it is not what you expect: the generic card is shown
instead. The component is the same on the page and in the modal. A display an
app adds takes precedence over a built-in one for the same tool. The old
frontend system gets the built-in displays only.

## Tools in the Assistant page

The Assistant page lists the actions discovered from the registry, grouped by the
plugin that registered them with their ID, title, description and attributes, and
the peer agents the agent can query in an **Agents** group. Each can be switched off for the next run from the panel.
See [Assistant page](./assistant-page.md#composer).

While a run is in flight, each call shows as a card with the tool's display
title, its arguments and its result, and Running, Failed or Done. Results longer
than `genai.chat.maxToolOutputBytes` (64 KiB by default) are cut in the card and
in the stored conversation; the model receives them in full. See
[Streaming, reasoning and tools](./assistant-page.md#streaming-reasoning-and-tools).
