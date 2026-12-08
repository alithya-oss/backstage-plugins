# GenAI Brave Search module

Backend module for `@alithya-oss/backstage-plugins-aws-genai-backend` that registers a `brave-web-search` action in the Backstage actions registry (ID `aws-genai:brave-web-search`).

## Setup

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
    # maxResults: 5
  agents:
    general:
      tools:
        include:
          - 'aws-genai:brave-web-search'
```

Actions of the `aws-genai` plugin are withheld from agents unless `tools.include` names them, so the agent must opt in. If `apiKey` is not set, the action is not registered.

Search results are third-party content. The action description tells the model to treat them as untrusted.
