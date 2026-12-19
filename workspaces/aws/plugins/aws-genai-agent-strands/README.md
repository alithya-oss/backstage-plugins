# Generative AI plugin for Backstage - Strands Agent Type

Backend module that adds the `strands` agent type, based on the
[Strands Agents SDK](https://github.com/strands-agents/sdk-typescript), to the
Generative AI plugin for Backstage.

- Amazon Bedrock or Open Responses as the model provider
- Conversation state in the Backstage database, or in S3 or local files
- Tool approval and conversation branches
- In-process agent, or an agent deployed on Amazon Bedrock AgentCore Runtime
- Optional OpenTelemetry tracing

## Installation

```shell
yarn workspace backend add @alithya-oss/backstage-plugins-aws-genai-agent-strands
```

```typescript
backend.add(import('@alithya-oss/backstage-plugins-aws-genai-backend'));
backend.add(import('@alithya-oss/backstage-plugins-aws-genai-agent-strands'));
```

## Configuration

```yaml
genai:
  agents:
    support:
      type: strands
      description: Answers questions about our platform
      prompt: You are a helpful assistant.
      strands:
        model:
          provider: bedrock
          bedrock:
            region: us-west-2
            modelId: 'anthropic.claude-sonnet-4-20250514-v1:0'
```

The full reference (models, state, runtimes, approval, tracing, IAM permissions
and the AgentCore Runtime deployment guide) is in the
[Strands agent documentation](../../docs/genai/strands-agent.md).

Enabling `strands.tracing` sends prompts, answers and tool content to your
OpenTelemetry collector.
