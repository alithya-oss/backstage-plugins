---
'@alithya-oss/backstage-plugins-aws-genai-backend': minor
---

A chat run can now be restricted to a subset of the Backstage search indexes.

The new `genai.search.indexes` block declares the indexes (`type`, `title` and
the registry `actions` that read it). Unset, it defaults to the indexes the
built-in actions cover: `software-catalog` and `techdocs`. The new
`GET /v1/agents/:agent/search-indexes` route lists them and reports whether any
action of the agent's allowlist covers each one.

`POST /v1/chat` accepts `enabledSearchIndexes`. The restriction is applied to
the tools handed to the agent: a tool whose indexes are all disabled is
withheld, and the `types` argument of a tool that takes one is narrowed to the
enabled indexes and made required. A request without the field behaves as
before.

`search-catalog` and `search-techdocs` now take an optional `types` input that
defaults to the index each one searched before.
