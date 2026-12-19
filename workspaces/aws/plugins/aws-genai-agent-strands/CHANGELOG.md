# @alithya-oss/backstage-plugins-aws-genai-agent-strands

## 0.2.0

### Minor Changes

- 2844314: Add the `strands` agent type for the GenAI plugin, based on the Strands Agents SDK. It supports Amazon Bedrock and Open Responses models, state in the Backstage database, S3 or files, tool approval, branching, Amazon Bedrock AgentCore Runtime and OpenTelemetry tracing. See the new Strands agent documentation.
- f65f1be: Pause the `strands` agent for tool approval, resume it from the stored snapshot, and branch a conversation from an earlier checkpoint.
