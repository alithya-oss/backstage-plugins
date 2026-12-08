# GenAI AgentCore Web Search module

Backend module for `@alithya-oss/backstage-plugins-aws-genai-backend` that registers an `agentcore-web-search` action in the Backstage actions registry (ID `aws-genai:agentcore-web-search`). It calls the [Amazon Bedrock AgentCore Web Search API](https://aws.amazon.com/blogs/machine-learning/introducing-the-web-search-api-on-amazon-bedrock-agentcore/) (`InvokeWebSearch`). Requests are signed with credentials resolved by `@backstage/integration-aws-node` from the `aws` config section (`aws.mainAccount`, or `aws.accounts` selected with `accountId`), so there is no API key.

## Setup

```ts
backend.add(
  import(
    '@alithya-oss/backstage-plugins-aws-genai-backend-module-agentcore-web-search'
  ),
);
```

```yaml
genai:
  agentcoreWebSearch:
    region: us-west-2 # must be a Region where the Web Search API is available
    # accountId: '123456789012' # an entry of aws.accounts, defaults to aws.mainAccount
    # maxResults: 5
    # includeDomains: [aws.amazon.com]
    # excludeDomains: []
  agents:
    general:
      tools:
        include:
          - 'aws-genai:agentcore-web-search'
```

The credentials need this IAM permission:

```json
{
  "Effect": "Allow",
  "Action": "bedrock-agentcore:InvokeWebSearch",
  "Resource": "arn:aws:bedrock-agentcore:<region>:aws:tool/web-search.v1"
}
```

The API is available in us-east-1, us-east-2, us-west-2, eu-west-1, ap-northeast-1 and ap-southeast-2, and is billed per query. The `region` is independent of the Region of your other AWS resources.

Domain filters come from config so the model cannot change them. Actions of the `aws-genai` plugin are withheld from agents unless `tools.include` names them. If `region` is not set, the action is not registered. Search results are third-party content, and the action description tells the model to treat them as untrusted.
