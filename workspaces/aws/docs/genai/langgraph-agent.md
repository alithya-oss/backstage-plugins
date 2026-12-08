# LangGraph agent

The `@alithya-oss/backstage-plugins-aws-genai-agent-langgraph` package implements an agent for the Generative AI plugin for Backstage based on [LangGraph.js](https://github.com/langchain-ai/langgraphjs).

Features:

1. [ReAct pattern](https://react-lm.github.io/) to use available tools to answer prompts
1. Choose between Amazon Bedrock, OpenAI or Ollama as the model provider
1. Optionally use the Backstage sqlite/Postgres database as a checkpoint store
1. Integrate with [LangFuse](https://github.com/langfuse/langfuse) for observability

## Requirements

This package uses LangChain.js 1.x and LangGraph.js 1.x. It requires Node.js 22 or later (the OpenAI client needs it). Custom tools and agent types passed to the GenAI plugins must be built with `@langchain/core` 1.x.

## Configuration

This agent can be configured at two different levels, global and per-agent

### Global

Global configuration values apply to all agents, all of this is optional:

```yaml
genai:
  langgraph:
    memory: # (Optional) Memory store to use
    recursionLimit: # (Optional) Limit the number of graph supersteps (default 25)
    langfuse: # (Optional) Configuration for LangFuse observability
      baseUrl: http://localhost:3001 # (Required) LangFuse URL
      publicKey: pk-aaa # (Required) Public key
      secretKey: sk-bbb # (Required) Secret key
```

The available options for `memory` are:

- `in-memory`: (Default) Store the agent state in memory
- `backstage`: Uses the Backstage database to store agent state, either sqlite or PostgresQL depending on the configuration

### Per-agent

Per-agent configuration only applies to the agent for which it corresponds. The available parameters are:

```yaml
genai:
  agents:
    general:
      description: [...]
      prompt: [...]
      langgraph:
        messagesMaxTokens: 100000 # (Required) Prune message history to maximum of this number of tokens
        temperature: 0 # (Optional) Model temperature
        maxTokens: 4000 # (Optional) Maximum output tokens
        topP: 0.9 # (Optional) Model topP
        # Only include the subsequent section for your model provider
        # Bedrock only
        bedrock:
          modelId: 'anthropic.claude-3-5-sonnet-20241022-v2:0' # (Required) Bedrock model ID
          region: us-west-2 # (Required) Bedrock AWS region
          profile: my-profile # (Optional) AWS CLI profile used to authenticate the Bedrock client
        # OpenAI only
        openai:
          apiKey: ${OPENAI_API_KEY} # (Required) OpenAI API key
          modelName: 'gpt-3.5-turbo-instruct' # (Optional) OpenAI model name
          baseUrl: ${OPENAI_API_BASE_URL} # (Optional) URL for OpenAI API endpoint
        ollama:
          model: ${OLLAMA_MODEL} # (Required) Ollama model name
          baseUrl: ${OLLAMA_BASE_URL} # (Required) Base URL for Ollama
```

#### Reasoning

Reasoning is off by default. Turn it on per agent to show the model's reasoning
above its answers in the Assistant page and the chat modal:

```yaml
genai:
  agents:
    default:
      langgraph:
        messagesMaxTokens: 150000
        maxTokens: 8000
        reasoning:
          enabled: true # (Required) Turns reasoning on
          budgetTokens: 4000 # (Optional) Bedrock only, at least 1024, default 4000
          # effort: medium # (Optional) OpenAI only: low, medium or high
        bedrock:
          modelId: 'anthropic.claude-sonnet-4-20250514-v1:0'
          region: us-west-2
```

| Provider | Supported models                                   | How it is requested                                          | Constraints                                                                                                                       |
| -------- | -------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Bedrock  | Claude (model ID contains `anthropic` or `claude`) | Extended thinking with `budgetTokens`                        | `maxTokens` must be set and greater than `budgetTokens`; `temperature` unset or `1`; `topP` unset or at least `0.95`; no `effort` |
| OpenAI   | Reasoning models                                   | Responses API with a reasoning summary and optional `effort` | No `budgetTokens`                                                                                                                 |
| Ollama   | Models that can think                              | `think: true`                                                | No `budgetTokens`, no `effort`                                                                                                    |

Other Bedrock models, Amazon Nova included, are rejected: the agent fails at
startup with a message naming the setting to change, rather than at the first
request. Reasoning signatures stay in the agent's memory and never reach the
browser or the stored conversation. With `messagesMaxTokens`, reasoning text
counts towards the limit and a tool call is never separated from its result.

#### Follow-up suggestions

`followUps: { enabled: true, model? }` on the agent turns on one short extra call
after each answer, to the same provider as the agent and without reasoning. Set
`model` to use a smaller model of that provider. See
[Suggestions](assistant-page.md#suggestions).

#### Bedrock credentials

By default the Bedrock client uses the default AWS SDK credential chain (environment variables, shared config, instance or container roles). Set `bedrock.profile` to use a specific AWS CLI profile instead. The profile can use SSO, `credential_process` (for example IAM Roles Anywhere), or static keys. When `profile` is not set, the default credential chain applies.

In this release, a bearer token set in the environment (`AWS_BEARER_TOKEN_BEDROCK`, or `BEDROCK_AWS_ACCESS_KEY_ID` with `BEDROCK_AWS_SECRET_ACCESS_KEY`) takes precedence over `profile`. Unset these variables if you want the profile to be used.

For local development, put per-developer settings such as the profile in `app-config.local.yaml`, which is gitignored:

```yaml
genai:
  agents:
    default:
      langgraph:
        bedrock:
          modelId: 'global.amazon.nova-2-lite-v1:0'
          region: ca-central-1
          profile: my-profile
```

### Tool calls

The agent reports each tool call as soon as the model asks for it, with its
arguments, then its result. A tool that throws does not end the run: the model
receives the error as the tool's result and can recover, and the card shows
**Failed**.

### Approval

A tool call can stop the run until the user approves it. The agent configuration
is the `tools.approval` block described in
[Approving tool calls](actions-and-tools.md#approving-tool-calls). The agent
pauses before the action runs, keeps the conversation in its checkpoint, and
continues from the user's answer: an approved call runs with the answering user's
credentials, a denied call returns "The user denied this action" to the model.
Use `genai.langgraph.memory: backstage` with PostgreSQL if a pending request has
to survive a restart. Custom agent types receive optional `resume` and `approval`
options on `stream` and can implement `getPendingApprovals`; an agent type that
does neither never pauses.

### Branches

Editing a sent message or regenerating an answer on the Assistant page starts
a new branch of the conversation. The backend records, on each stored user
message, the checkpoint the agent was at before it, and runs the branch from
that checkpoint (`configurable.checkpoint_id`), which LangGraph treats as a fork
of the same thread. The model sees exactly the history up to the edited point,
tool calls and reasoning included, and nothing of the branches beside it.

Branches need a checkpointer that keeps old checkpoints across restarts: use
`genai.langgraph.memory: backstage` with PostgreSQL. With `in-memory`, or with
`backstage` on SQLite (which keeps checkpoints in memory), the checkpoints are
lost on restart: the page then hides Edit and Regenerate on the older messages
and the backend answers `409` to a request for them. Custom agent types opt in
by implementing `getCheckpointId` and `hasCheckpoint` and honouring the
`checkpointId` option of `stream`; an agent type without them never branches.

### Page context

When a conversation is opened from the [chat modal](chat-modal.md), the backend
passes a short text about the page to the agent for that run only. The LangGraph
agent adds it to the system message the model sees on that call. It is not added
to the saved conversation, so it is not kept between runs, does not count against
`messagesMaxTokens` and does not appear in history or titles. Custom agent types
receive the text as an optional run context.

### Model status

The Assistant page shows the model of the agent. The LangGraph agent type
reports the provider, the model ID, the region (Bedrock) and the base URL
(OpenAI, Ollama). It never reports the API key, the Bedrock profile or any
credential, and strips user information and query string from base URLs.
The optional connection check, run when a user presses **Check connection**,
calls `GET {baseUrl}/api/tags` for Ollama and `GET {baseUrl}/models` for OpenAI
(the default OpenAI URL when `baseUrl` is unset), with the configured key and a
5 second timeout. Bedrock makes no call and stays _Configured_. Custom agent
types can offer the same by implementing the optional `describeModel` and
`checkModel` methods.
