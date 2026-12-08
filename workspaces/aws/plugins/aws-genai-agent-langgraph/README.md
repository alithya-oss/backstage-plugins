# Generative AI plugin for Backstage - LangGraph Agent Type

This package implements an agent for the Generative AI plugin for Backstage based on [LangGraph.js](https://github.com/langchain-ai/langgraphjs).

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

#### Follow-up suggestions

With `followUps: { enabled: true, model? }` on the agent, this agent type makes
the short extra model call that proposes follow-ups after an answer. It uses
the agent's provider and model, without reasoning, unless `model` names another
model of that provider. See
[Suggestions](../../docs/genai/assistant-page.md#suggestions).

#### Reasoning

Off by default. `reasoning: { enabled: true, budgetTokens?, effort? }` under
`langgraph` shows the model's reasoning in the chat. Bedrock supports Claude
models (`budgetTokens`, with `maxTokens` greater than it and `temperature` unset
or 1), OpenAI uses the Responses API (`effort`), Ollama asks the model to think.
Unsupported combinations, such as Amazon Nova on Bedrock, stop the backend at
startup with a clear message. See the
[LangGraph agent documentation](../../docs/genai/langgraph-agent.md#reasoning).

Tool calls are reported with their result, and a tool that fails returns its
error to the model instead of ending the run.

#### Tool approval

`tools.approval` on the agent (`required` globs, `destructive`, `timeoutMinutes`)
makes a tool call wait for the user's Approve or Deny before it runs. Destructive
actions that `tools.include` opts in ask by default. See
[Approving tool calls](../../docs/genai/actions-and-tools.md#approving-tool-calls).

#### Branches

Editing a message or regenerating an answer forks the conversation from an
earlier checkpoint. Use `genai.langgraph.memory: backstage` with PostgreSQL so
those checkpoints survive a restart; otherwise older messages can no longer be
edited after one. See [Branches](../../docs/genai/langgraph-agent.md#branches).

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
