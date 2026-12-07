# Assistant page

The plugin ships a second chat page next to the historical one. It is built with
[Assistant UI](https://www.assistant-ui.com/) and adds a side panel to switch the
agent's tools and search indexes on or off for the next run, and to reopen recent
conversations. The historical chat page is unchanged and stays available.

## Route and navigation

The page is mounted per agent at `/aws-genai-assistant/:agentName`, next to the
historical page at `/aws-genai/:agentName`. Override the path in
`app-config.yaml` if you prefer another one:

```yaml
app:
  extensions:
    - page:aws-genai/assistant:
        config:
          path: /assistant/:agentName
```

As with the historical page, the plugin contributes no sidebar entry, because the
route needs an agent name. Add one entry per page in your app's sidebar. The two
entries should use distinct icons:

```tsx
<SidebarItem icon={ChatIcon} to="aws-genai/general" text="Chat Assistant" />
<SidebarItem
  icon={AssistantIcon}
  to="aws-genai-assistant/general"
  text="Assistant UI"
/>
```

An application that upgrades the plugin and mounts only the historical page
behaves as before.

## Search indexes

Backstage cannot list the indexes a search backend has collators for, so the
indexes offered in the side panel are declared in configuration:

```yaml
genai:
  search:
    indexes:
      - type: software-catalog
        title: Software Catalog
        actions:
          - search-catalog
      - type: techdocs
        title: TechDocs
        actions:
          - search-techdocs
          - read-techdocs
```

`type` is required. `title` defaults to the type, and `actions` lists the
registry actions that read the index. When the block is unset, the page offers
the two indexes covered by the built-in search actions: `software-catalog` and
`techdocs`. Switching an index off removes the actions that read it from the next
run. An agent can never reach an action its `genai.agents.<name>.actions`
allowlist does not grant.

## Deployment order

Every change is additive, but the order matters. Deploy the backend first:

1. `@alithya-oss/backstage-plugins-aws-genai-common`, then
   `@alithya-oss/backstage-plugins-aws-genai-backend`.
2. `@alithya-oss/backstage-plugins-aws-genai` and the application that mounts the
   page.

An older frontend keeps working against a newer backend, because it sends none of
the new request fields and receives none of the new events. A newer frontend
against an older backend asks for endpoints that do not exist. No configuration is
required: without `genai.search.indexes` the two core indexes are offered, and
without `enabledActions` a run reaches everything its allowlist already allowed.

## Not included

The page does not edit a sent message and does not regenerate a reply. The
conversation's memory is held by the agent, so truncating it would need support
in the agent implementation that does not exist yet.
