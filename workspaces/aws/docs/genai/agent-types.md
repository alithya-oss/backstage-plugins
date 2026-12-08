# Agent implementation

For the purposes of this plugin we'll consider LLM agents to be AI tools that display a certain amount of reasoning capabilities and memory, with the ability to perform tasks and interact with other systems autonomously.

As this space is rapidly evolving, this plugin takes no opinionated stance on how agents should be implemented. It can also be desirable to provide different implementations of agents for specific purposes.

An agent implementation needs to implement the [AgentType](https://github.com/alithya-oss/backstage-plugins/blob/main/workspaces/aws/plugins/aws-genai-node/src/types.ts) interface. It has two required functions:

1. A `stream` function for chat, session-based use-cases. Besides the message it receives optional `resume` (tool approval answers), `approval`, `runContext` and `checkpointId` (to start a branch from an earlier point).
2. A `generate` function for transactional use-cases

It also has optional functions the backend calls when present: `getPendingApprovals`, `getCheckpointId`, `hasCheckpoint`, `suggestFollowUps`, `describeModel` and `checkModel`. An agent that leaves them out works, without approvals, branching, follow-ups or the model status.

The [LangGraph agent implementation](langgraph-agent.md) can be used as a reference.

Agents are expected to:

1. Apply configuration such as the system prompt
1. Appropriately invoke the list of tools provided
1. Provide "memory" of message history
