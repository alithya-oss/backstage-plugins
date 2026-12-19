# Generative AI plugin for Backstage (Experimental)

This experimental Backstage plugin helps build generative AI assistants in a manner that can leverage the broader Backstage plugin ecosystem. It relies on "tool use" to provide LLMs with access to existing Backstage backend plugins so that the models can access data via Backstage such as the catalog, TechDocs, CI/CD, Kubernetes resources etc.

![Screenshot](images/hero.png)

Features:

- An Assistant page with a conversation history, streamed answers, tool calls,
  cited sources, message editing and follow-up suggestions
- A chat modal on the Search page, the catalog and entity pages, which sends the
  page as context
- Tool calls that wait for the user's approval before they run
- Configure multiple AI "agents" for specific purposes
- Modular approach to providing agent implementations
- Provide "tools" to agents through the Backstage actions registry, including web
  search with Brave or Amazon Bedrock AgentCore

The historical chat page at `/aws-genai/:agentName` is deprecated. See
[Moving from the deprecated chat page](assistant-page.md#moving-from-the-deprecated-chat-page).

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

## Packages

| Package                                                                        | Description                                                 |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `@alithya-oss/backstage-plugins-aws-genai`                                     | Frontend plugin providing the Assistant page and chat modal |
| `@alithya-oss/backstage-plugins-aws-genai-backend`                             | Backend plugin exposing the agent API                       |
| `@alithya-oss/backstage-plugins-aws-genai-node`                                | Node library with the extension points and agent types      |
| `@alithya-oss/backstage-plugins-aws-genai-common`                              | Types shared between the frontend and the backend           |
| `@alithya-oss/backstage-plugins-aws-genai-agent-langgraph`                     | LangGraph based agent implementation used by this guide     |
| `@alithya-oss/backstage-plugins-aws-genai-agent-strands`                       | Strands Agents SDK based agent implementation               |
| `@alithya-oss/backstage-plugins-aws-genai-backend-module-brave-search`         | Web search action backed by the Brave Search API            |
| `@alithya-oss/backstage-plugins-aws-genai-backend-module-agentcore-web-search` | Web search action backed by Amazon Bedrock AgentCore        |

## Documentation

1. [Installation](installation.md): install and configure the plugin and your first agent.
1. [Assistant page](assistant-page.md): the chat page, and how to move from the deprecated one.
1. [Chat modal](chat-modal.md): ask the assistant from the Search page, the catalog and entity pages.
1. [Actions and tools](actions-and-tools.md): give agents access to Backstage data and let agents talk to each other.
1. [Architecture](../architecture/index.md): how the packages fit together, with LikeC4 diagrams.
1. [LangGraph agent](langgraph-agent.md): full configuration reference for the provided agent implementation.
1. [Strands agent](strands-agent.md): the Strands based agent implementation, with Amazon Bedrock AgentCore Runtime support.
1. [Prompting tips](prompting-tips.md): various tips on how to configure the agent system prompt.
1. [Agent implementation](agent-types.md): provide an implementation for how an agent responds to prompts.

## Provenance and attribution

These packages are a fork of the GenAI plugins from
[awslabs/backstage-plugins-for-aws](https://github.com/awslabs/backstage-plugins-for-aws/tree/main/plugins/genai),
originally published as `@aws/genai-plugin-for-backstage*`. This documentation is
derived from the upstream documentation.

Portions of this content are Copyright Amazon.com, Inc. or its affiliates, licensed
under the Apache License, Version 2.0. The fork is maintained independently in
this repository and is not supported by AWS.

| Upstream package                                  | Fork                                                       |
| ------------------------------------------------- | ---------------------------------------------------------- |
| `@aws/genai-plugin-for-backstage`                 | `@alithya-oss/backstage-plugins-aws-genai`                 |
| `@aws/genai-plugin-for-backstage-common`          | `@alithya-oss/backstage-plugins-aws-genai-common`          |
| `@aws/genai-plugin-for-backstage-node`            | `@alithya-oss/backstage-plugins-aws-genai-node`            |
| `@aws/genai-plugin-for-backstage-backend`         | `@alithya-oss/backstage-plugins-aws-genai-backend`         |
| `@aws/genai-plugin-langgraph-agent-for-backstage` | `@alithya-oss/backstage-plugins-aws-genai-agent-langgraph` |
