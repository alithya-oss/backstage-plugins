# Architecture

The architecture of the GenAI plugins is modeled with [LikeC4](https://likec4.dev). The model sources are in [`docs/architecture/c4`](https://github.com/alithya-oss/backstage-plugins/tree/main/workspaces/aws/docs/architecture/c4): `spec.c4` (element kinds), `model.c4` (elements and relationships) and `views.c4` (views).

The diagrams below are Mermaid summaries of the model views `context`, `containers` and `chatRun`. Two more views, `frontend` and `backend`, show the components inside each package. To browse all of them, run this from `workspaces/aws/docs/architecture`:

```sh
npx likec4 start c4
npx likec4 validate c4
```

## System context

```mermaid
flowchart LR
  user["Backstage user"] --> genai["AWS GenAI plugin"]
  genai --> bedrock["Amazon Bedrock"]
  genai --> other["OpenAI / Ollama"]
  genai --> agentcore["Amazon Bedrock AgentCore<br/>(Web Search API)"]
  genai --> brave["Brave Search API"]
  genai --> langfuse["LangFuse (optional)"]
  genai --> core["Backstage core services"]
  genai --> catalog["Backstage catalog"]
  genai --> others["TechDocs, Search and other plugin actions"]
```

The user chats through the Assistant page, the chat modal, or the deprecated historical page. The LangGraph agent calls the model providers. The two web search modules call AgentCore and Brave. AgentCore is an external service used for web search only. The repository has no AgentCore agent type.

## Containers

```mermaid
flowchart LR
  subgraph fe["aws-genai (frontend)"]
    assistant["Assistant page<br/>composer, branching"]
    modal["Chat modal"]
    legacy["Historical page (deprecated)"]
    api["AgentApiClient"]
  end
  assistant --> api
  modal --> api
  legacy --> api
  api -- "HTTP /api/aws-genai/v1/*, SSE" --> backend["aws-genai-backend<br/>router, run pipeline, history store, actions"]
  fe --> common["aws-genai-common"]
  backend --> common
  backend --> node["aws-genai-node<br/>extension points"]
  langgraph["aws-genai-agent-langgraph"] --> node
  langgraph --> backend
  agentcoreSearch["agentcore-web-search module"] --> backend
  braveSearch["brave-search module"] --> backend
```

The modules and the agent plug into the backend through the extension points in `aws-genai-node` and the Backstage actions registry.

## One chat run

```mermaid
sequenceDiagram
  participant B as AgentApiClient
  participant R as Router
  participant S as DefaultAgentService
  participant L as RunLock
  participant P as RunPlanner
  participant A as LangGraph agent
  participant M as Amazon Bedrock
  participant H as History store
  B->>R: POST /api/aws-genai/v1/chat
  R->>S: stream()
  S->>S: validateRunRequest
  S->>H: open session
  S->>L: acquire(sessionId)
  S->>P: plan (fresh, resume, supersede, branch)
  S->>A: startAgentRun, agent.stream
  A->>M: model call
  S->>S: decorateRunStream (sources, tool output limits, approval audit)
  R-->>B: text/event-stream
  S->>H: finishRun, record turns
  S->>L: release
```

A second request for the same session while the lock is held returns 409. The lock is in memory and covers one backend instance. If a step after the lock fails, the lock is released and the error is returned as an error event.
