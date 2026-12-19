# GenAI plugins architecture

This page describes how the GenAI packages of this workspace fit together. The
diagrams are generated from the [LikeC4](https://likec4.dev/) model in
[`docs/architecture/c4/`](https://github.com/alithya-oss/backstage-plugins/tree/main/workspaces/aws/docs/architecture/c4):

| File       | Content                                                     |
| ---------- | ----------------------------------------------------------- |
| `spec.c4`  | Element kinds, relationship kinds and tags                  |
| `model.c4` | Packages, their components, outside services, relationships |
| `views.c4` | The diagrams on this page                                   |

## System context

People reach the plugins from the Backstage app, or from an MCP client through
the actions registry. The agent calls a model provider and, when the web search
modules are configured, a search API. Dashed boxes are optional.

![System context](images/index.png)

## Packages

The frontend plugin talks to the backend plugin only. The backend plugin runs
each chat through an agent type: the LangGraph module provides `langgraph-react`
and the Strands module provides `strands`, both through the extension points of
`aws-genai-node`. Agents reach Backstage data
through the actions registry, where the backend plugin, the catalog and the web
search modules register their actions. The `mcp-actions-backend` exposes the same
registry to MCP clients. `aws-genai-common`, the types and event schema shared by
the frontend and the backend, is left out of the diagram.

![Packages](images/containers.png)

## Frontend plugin

The Assistant page, the chat modal and the deprecated chat page share one API
client. The chat modal hands its conversation over to the Assistant page, and the
deprecated page links to it. Plugins can render their own tool calls through the
tool UI blueprint.

![Frontend plugin](images/frontend.png)

## Backend plugin

The router delegates to the agent service, which runs each chat through the run
pipeline in `service/run/`: request checks, the per-conversation run lock, the run
planner, the agent start, stream decoration, and recording with follow-ups. The
session store keeps conversations, turns and branches in the Backstage database.
The MCP service serves each agent as an MCP tool.

![Backend plugin](images/backend.png)

## LangGraph agent

The ReAct agent calls the configured model provider and invokes tools through the
actions service. Its checkpointer keeps the agent memory in memory, or in the
Backstage database with `memory: backstage`, which editing and regenerating older
messages need after a restart.

![LangGraph agent](images/agent.png)

## Strands agent

The `strands` agent type runs in process or on an AgentCore Runtime. In process,
the agent is built for each call with the caller's credentials. A tool bridge
turns registry actions, peer agents and toolkit tools into Strands tools, and an
approval hook pauses gated calls. The session manager keeps state, pending
approvals and branches in the Backstage database, S3 or local files. Tracing uses
the registered OpenTelemetry provider or exports over OTLP. With
`runtime.type: agentcore`, a deployed runtime owns its tools and state.

![Strands agent](images/strandsAgent.png)

## A chat run

The steps of one message sent from the Assistant page, up to the stored answer.

![A chat run](images/chatRun.png)

## Editing the diagrams

The model is checked and rendered with the LikeC4 CLI, which is not a dependency
of the workspace. Run it with `npx` from `workspaces/aws`:

```shell
# Browse the diagrams with live reload while you edit
npx likec4@1.61.1 start docs/architecture/c4

# Check the model
npx likec4@1.61.1 validate --json --no-layout \
  --file docs/architecture/c4/spec.c4 \
  --file docs/architecture/c4/model.c4 \
  --file docs/architecture/c4/views.c4 \
  docs/architecture/c4

# Regenerate the images on this page
npx likec4@1.61.1 export png -o docs/architecture/images docs/architecture/c4
```

The PNG export uses a headless Chromium. The first time, install it with the
Playwright bundled with LikeC4 when the CLI asks for it. The exported images are
large; they were scaled down to at most 2800 pixels wide, 4000 for the chat run,
before they were committed.
