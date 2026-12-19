# Strands agent

The `@alithya-oss/backstage-plugins-aws-genai-agent-strands` package adds the
`strands` agent type to the Generative AI plugin for Backstage. It is based on the
[Strands Agents SDK](https://github.com/strands-agents/sdk-typescript) and sits
beside the [LangGraph agent](langgraph-agent.md). Both can run in the same
backend, one per agent.

Features:

1. Amazon Bedrock or an Open Responses API as the model provider
1. Conversation state in the Backstage database, or in a Strands session manager (S3 or local files)
1. Tool approval and conversation branches, as with the LangGraph agent
1. Registry actions, peer agents and toolkit tools such as the Brave search action
1. Runs in the Backstage backend, or calls an agent deployed on Amazon Bedrock AgentCore Runtime
1. Optional OpenTelemetry tracing

## Requirements

The package pins `@strands-agents/sdk` to `~1.29.0`. It declares `zod ^4` and `openai ^6`, which can coexist with the
`zod ^3.25` and `openai ^7` that the LangGraph package uses.

## Installation

```shell
yarn workspace backend add @alithya-oss/backstage-plugins-aws-genai-backend @alithya-oss/backstage-plugins-aws-genai-agent-strands
```

```typescript
const backend = createBackend();
// ...
backend.add(import('@alithya-oss/backstage-plugins-aws-genai-backend'));
backend.add(import('@alithya-oss/backstage-plugins-aws-genai-agent-strands'));
// ...
backend.start();
```

The module creates its own table, `aws_genai_strands_snapshots`, the first time
the backend starts. It keeps its migration history in `knex_migrations_strands`,
so it does not interfere with the migrations of the other plugins.

## Configuration

Set `type: strands` on the agent and add a `strands` block. The prompt, tools and
peer agents are configured as for any agent (see
[Actions and tools](actions-and-tools.md)).

```yaml
genai:
  agents:
    support:
      type: strands
      description: [...]
      prompt: [...]
      strands:
        model: # (Required unless runtime.type is agentcore)
          provider: bedrock # (Required) bedrock or open-responses
          bedrock:
            region: us-west-2 # (Required) Bedrock AWS region
            modelId: 'anthropic.claude-sonnet-4-20250514-v1:0' # (Required) Bedrock model ID
            profile: my-profile # (Optional) AWS CLI profile
            maxTokens: 4000 # (Optional) Maximum output tokens
            temperature: 0 # (Optional) Model temperature
            topP: 0.9 # (Optional) Model topP
          openResponses: # Only for provider: open-responses
            apiKey: ${OPENAI_API_KEY} # (Required) Secret
            modelId: gpt-4.1 # (Required) Model ID
            baseUrl: https://api.openai.com/v1 # (Optional) Defaults to the OpenAI API
            maxTokens: 4000 # (Optional)
            temperature: 0 # (Optional)
            topP: 0.9 # (Optional)
        state: # (Optional) Defaults to the Backstage database
          type: database # database or session-manager
          sessionManager: # Only for type: session-manager
            storage: s3 # s3 or file
            s3:
              bucket: my-genai-state # (Required)
              prefix: strands/ # (Optional)
              region: us-west-2 # (Optional)
              profile: my-profile # (Optional)
            file:
              directory: /var/lib/backstage/strands # (Required)
        runtime: # (Optional) Defaults to in-process
          type: in-process # in-process or agentcore
          agentcore: # Only for type: agentcore
            runtimeArn: arn:aws:bedrock-agentcore:us-west-2:111122223333:runtime/my_agent-AbC123 # (Required)
            region: us-west-2 # (Optional) Defaults to the region in the ARN
            profile: my-profile # (Optional)
        approval: # (Optional)
          required: ['scaffolder:*'] # Globs on action IDs that always ask
          destructive: require # require (default) or skip
          timeoutMinutes: 30 # How long a request stays valid
        tracing:
          enabled: false # (Optional) Default false
```

The backend validates the block when it starts. A setting that cannot work stops
the startup with a message that names the agent and the key, for example
`genai.agents.support.strands.model.bedrock.modelId is required`.

### Models

| Provider         | Setting         | Notes                                                                                                 |
| ---------------- | --------------- | ----------------------------------------------------------------------------------------------------- |
| `bedrock`        | `bedrock`       | Uses the default AWS SDK credential chain, or `profile` when it is set.                               |
| `open-responses` | `openResponses` | Uses the Responses API. Works with OpenAI and with any gateway that implements it, through `baseUrl`. |

The API key of `open-responses` is secret configuration. It is kept in the model
client and never appears in errors, logs, `describeModel` or traces.

### State

| `state.type`      | Where the conversation is kept                             | Restart | Several backends |
| ----------------- | ---------------------------------------------------------- | ------- | ---------------- |
| `database`        | The plugin database (SQLite for development, PostgreSQL)   | Kept    | Shared           |
| `session-manager` | S3 (`s3`) or a directory (`file`), through the Strands SDK | Kept    | S3 only          |

A conversation is a Strands session whose id is the Backstage session id. Each
agent keeps its own conversations, and every query is limited to one session.
Pending approvals and conversation branches are stored with the conversation, so
both survive a restart with any of the three storages. `file` is meant for local
development: it does not share state between backend instances.

Conversations created with the LangGraph agent are not migrated.

### Runtimes

`in-process` (default) runs the agent in the Backstage backend. It supports
every feature of the page: registry actions, peer agents, approval and branches.

`agentcore` calls an agent that you deployed on Amazon Bedrock AgentCore Runtime
(see [Deploying on AgentCore Runtime](#deploying-on-agentcore-runtime)). The
remote agent owns its model, state and tools, so:

- `state`, `tools`, `actions` and `peerAgents` must not be set. The backend
  refuses to start otherwise and names the key. `model` is not used.
- There is no approval, no branching and no follow-up suggestion.
- `checkModel` reads the status of the runtime with a read-only `GetAgentRuntime`
  call. The module never creates, updates or deletes a runtime.

### Approval and branches

Tool approval works as described in
[Approving tool calls](actions-and-tools.md#approving-tool-calls), with the
`approval` block under `strands` instead of `tools`. The agent pauses before the
action runs and saves the pending request in the conversation snapshot. An
approved call runs with the credentials of the user who answered, and a denied or
expired call returns the same refusal text to the model as the LangGraph agent.

Editing a message or regenerating an answer starts a branch from an earlier
snapshot. Earlier snapshots are never rewritten, so the other branches stay
available. See the [Assistant page](assistant-page.md).

### Tracing

With `tracing.enabled: true` the Strands SDK emits OpenTelemetry spans.

- If your Backstage process already registered an OpenTelemetry tracer provider,
  the spans go to its exporter and the module adds none.
- Otherwise the module registers an OTLP exporter that reads the standard
  `OTEL_EXPORTER_OTLP_*` environment variables. It never replaces a provider that
  exists.
- With tracing off, the module sets nothing up.

The OpenTelemetry SDK packages are optional peer dependencies. Install them in the
backend when you enable tracing without a provider of your own:

```shell
yarn workspace backend add @opentelemetry/sdk-trace-base @opentelemetry/sdk-trace-node @opentelemetry/resources @opentelemetry/sdk-metrics @opentelemetry/exporter-trace-otlp-http @opentelemetry/exporter-metrics-otlp-http
```

> **Warning:** spans can contain prompts, model answers and tool arguments and
> results. Enabling tracing sends conversation content to your collector. Only
> enable it for a collector that you trust with that content.

## IAM permissions

The backend calls AWS with its own identity (the default credential chain, or the
`profile` of the setting). Grant only what the agent uses:

| Feature                  | Actions                                                                     | Resource                                   |
| ------------------------ | --------------------------------------------------------------------------- | ------------------------------------------ |
| Bedrock model            | `bedrock:InvokeModel`, `bedrock:InvokeModelWithResponseStream`              | The model or inference profile ARN         |
| AgentCore Runtime        | `bedrock-agentcore:InvokeAgentRuntime`, `bedrock-agentcore:GetAgentRuntime` | The runtime ARN (and `runtime-endpoint/*`) |
| S3 session manager state | `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject`, `s3:ListBucket`          | The bucket, limited to the `prefix`        |

## Deploying on AgentCore Runtime

This guide deploys a small Strands agent on Amazon Bedrock AgentCore Runtime and
connects it to Backstage. The module does not deploy anything for you. The agent
below serves the wire format the module understands.

### Wire format

The module sends this JSON payload to the runtime, with the Backstage session id
as the runtime session id (padded to the 33 characters that AgentCore requires):

```json
{ "prompt": "the user message", "sessionId": "..." }
```

The runtime answers with one JSON object per line, optionally prefixed with
`data: ` (server-sent events):

| `type`       | Fields                    | Chat event                      |
| ------------ | ------------------------- | ------------------------------- |
| `text`       | `token`                   | Text added to the answer        |
| `tool`       | `id`, `name`, `input`     | A tool call                     |
| `toolResult` | `id`, `output`, `isError` | The result of a tool call       |
| `error`      | `message`                 | An error, which ends the answer |
| `done`       |                           | The end of the answer           |

Other lines and other types are ignored. If the stream ends without `done`, the
module ends the answer itself. A request that carries a `responseFormat` (used by
non-streaming generation) also sends it in the payload.

### Reference agent

Create `agent.py`:

```python
from bedrock_agentcore.runtime import BedrockAgentCoreApp
from strands import Agent

app = BedrockAgentCoreApp()
agent = Agent(
    system_prompt="You are a helpful assistant for our developer portal.",
    callback_handler=None,
)


@app.entrypoint
async def invoke(payload, context):
    try:
        async for event in agent.stream_async(payload.get("prompt", "")):
            if "data" in event:
                yield {"type": "text", "token": event["data"]}
                continue
            message = event.get("message") or {}
            for block in message.get("content", []):
                if "toolUse" in block:
                    use = block["toolUse"]
                    yield {
                        "type": "tool",
                        "id": use["toolUseId"],
                        "name": use["name"],
                        "input": use.get("input", {}),
                    }
                elif "toolResult" in block:
                    result = block["toolResult"]
                    yield {
                        "type": "toolResult",
                        "id": result["toolUseId"],
                        "output": result.get("content", []),
                        "isError": result.get("status") == "error",
                    }
        yield {"type": "done"}
    except Exception as error:  # report it, do not leak a stack trace
        yield {"type": "error", "message": str(error)}


if __name__ == "__main__":
    app.run()
```

Create `requirements.txt`:

```text
strands-agents
bedrock-agentcore
```

The agent runs on Amazon Bedrock by default, so enable model access for the
model of your choice in the target region. Add your own tools to the `Agent`
(`tools=[...]`): they run inside the runtime, with the runtime's IAM role.

### Deploy

With the [AgentCore starter toolkit](https://github.com/aws/bedrock-agentcore-starter-toolkit):

```shell
pip install bedrock-agentcore-starter-toolkit
agentcore configure --entrypoint agent.py
agentcore launch
agentcore invoke '{"prompt": "Hello"}'
agentcore status
```

`agentcore status` prints the ARN of the runtime. The execution role created by
the toolkit must be allowed to invoke the Bedrock model the agent uses.

### Connect Backstage

1. Grant the backend identity `bedrock-agentcore:InvokeAgentRuntime` and
   `bedrock-agentcore:GetAgentRuntime` on the runtime ARN.
1. Add the agent:

   ```yaml
   genai:
     agents:
       remote:
         type: strands
         description: Answers questions with our AgentCore agent
         prompt: unused # The remote agent owns its own system prompt
         strands:
           runtime:
             type: agentcore
             agentcore:
               runtimeArn: arn:aws:bedrock-agentcore:us-west-2:111122223333:runtime/my_agent-AbC123
   ```

1. Restart the backend and ask the agent a question from the Assistant page.

If the answer fails, check that the backend identity can invoke the runtime and
read the logs of the runtime in Amazon CloudWatch. The Assistant page shows the
status of the runtime in place of the model.
