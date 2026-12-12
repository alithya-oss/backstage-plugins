## Why

Kiro administrators have no place inside Backstage to see who is using how many
Kiro credits, who is in overage, and which subscription tier each person holds.
Today that data sits in Kiro's own console and in CSV files in S3. Developers, group
owners and managers cannot see their own budget or spot an overage before it is billed.

The request (ALYAPFS-22) is a Kiro cockpit in Backstage, modelled on the
`copilot` workspace in `backstage/community-plugins`.

## What Changes

- **Sync the fork first.** `alithya-oss/backstage-plugins` does not contain
  `workspaces/copilot` (its workspaces are `aws`, `changelog`, `mcp-chat`, `rag-ai`,
  `repo-tools`), so it is behind `backstage/community-plugins`. The first Apply task
  is to sync it with upstream, so the new workspace can copy the current copilot layout.
- **New workspace `workspaces/kiro`** on the New Frontend System and New Backend
  System, with three packages (names to be confirmed in Design):
  - `kiro` (frontend plugin)
  - `kiro-backend` (reads and aggregates the usage data, serves the API)
  - `kiro-common` (shared types and permissions)
- **Tab `Kiro` on User and Group entity pages**, via `EntityContentBlueprint`, showing:
  budget, overage alarm, credit consumption, subscription attribution, and a
  consumption histogram with daily, weekly, monthly, quarterly (3 months) and
  half-yearly (6 months) periods.
- **Sidebar entry `Kiro`**, via `PageBlueprint` and a nav item, with the same five
  elements for the whole organization.
- **User and Group mapping by email.** A User entity maps to a Kiro subscriber through
  `spec.profile.email` matched to the report's `User_Email`. A Group maps to the
  union of its (transitive) User members.
- **Budget comes from Kiro.** The plugin does not store budgets. It displays what
  Kiro reports (`Usage_Limit`, `Overage_Cap`).
- **Permissions designed for later RBAC.** The sidebar page is visible to everyone
  for now. Defining resource-less permissions now (for example `kiro.usage.read` for
  the sidebar page and `kiro.usage.read.entity` for the entity tabs) and checking them
  in the backend with an allow-by-default policy lets an RBAC policy restrict access
  later with no code change and no breaking API.

## Data source comparison

All Kiro-side facts below come from the Kiro enterprise documentation
(kiro.dev/docs/enterprise/monitor-and-track/user-activity and the CSV reference
page) and the AWS Cloud Financial Management blog post on Kiro per-developer credit
usage.

Needed fields: per-user credits used, budget (limit), overage used, overage enabled,
subscription tier, email for the User mapping, and day-level granularity (the longest
histogram period is 6 months, the shortest is daily).

| Option | Per-user credits | Budget | Overage | Tier | Email | Granularity | Auth and cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A. Kiro CSV user activity report in S3 | `Credits_Used` | `Usage_Limit`, `Overage_Cap` | `Overage_Credits_Used`, `Overage_Enabled` | `Subscription_Tier` (PRO, PRO_PLUS, PRO_MAX, POWER, POOLING) | `User_Email` | One row per user, client type and day. Delivered daily at 02:00 UTC for the previous day | Read-only `s3:GetObject` and `s3:ListBucket` on one bucket. S3 storage only. Bucket must be in the Kiro profile Region and account |
| B. OpenTelemetry daily metrics (`kiro.daily.*`) | Same daily metrics as A | Same as A | Same as A | Same as A | Not confirmed in docs | Daily, 00:30 UTC | Needs an OTLP collector and a metrics store to query. Not available in GovCloud. Backstage would need a second system to read from |
| C. OpenTelemetry real-time events | Per LLM request | No | No | No | Not confirmed | Per request | Collector plus storage. Only in US East (N. Virginia) and Europe (Frankfurt). Volume and cost are much higher than needed for daily totals |
| D. Cost Explorer or CUR 2.0 | Cost per account or per tag, not per-user credits | No | Overage only as dollars on the invoice | No | No | Daily or hourly cost | Needs user-attribute cost allocation set up to get a per-user split. Cost lags and cannot show the limit |
| E. CloudWatch | No per-user Kiro metrics found in the docs | No | No | No | No | n/a | Not a Kiro data source |
| F. Kiro console dashboard or an admin API | Console only, aggregate view | Console only | Console only | Console only | Console only | n/a | No Kiro administration API for usage was found in the documentation. Scraping the console is unsupported |

### Recommendation: option A, the S3 CSV user activity report

It is the only source that carries every needed field in one place: credits, limit,
overage state and amount, tier and email. Its daily granularity covers all five
histogram periods, because weekly, monthly, quarterly and half-yearly series are sums
of daily rows. It needs only read access to a bucket, and the cost is S3 storage.

Consequences the design must handle:

- **Freshness.** Data is as of the previous day (02:00 UTC). The UI shows a "data as
  of" date. Real-time overage alarms are out of scope.
- **Retention.** The 6-month histogram needs 6 months of files in the bucket.
  The bucket lifecycle must keep at least that long, and the backend should aggregate
  incrementally into its own database to avoid re-reading every CSV on each request.
- **Dynamic columns.** Model and tool columns change per day, so the parser reads by
  header name and ignores unknown columns.
- **Multiple accounts.** Kiro does not write cross-account, so config accepts a list
  of buckets (one per account) and merges them.
- **Privacy.** The files identify individual users. Access to the data is limited to
  the plugin backend, and the entity tab shows only the entity's own subscribers.
- **Overage alarm.** Derived from the report: overage enabled with
  `Overage_Credits_Used > 0`, and a warning when credits used reach a configurable
  percentage of the limit.

The choice is confirmed or revised in the Design step (ALYAPFS-25).

## Non-goals

- Changing budgets, seats or subscriptions in Kiro.
- Real-time usage or alerting outside Backstage.
- Prompt logging or tool-call analytics.
- Enforcing RBAC now; only making it possible without breaking changes.

## Impact

- **New code:** `workspaces/kiro/` (three packages, dev app, changesets, `bcp.json`,
  `backstage.json`), `openspec/specs/` capability specs, CODEOWNERS entry.
- **Existing code:** none, apart from the upstream sync commit.
- **Operations:** an AWS role or credentials with read access to the report bucket(s),
  and Kiro CSV export turned on by a Kiro administrator.
- **Open points for Design:** exact package names, caching and aggregation store,
  email matching rules (case folding, users with no email), how Group membership is
  resolved, the thresholds for the alarm, and which Backstage release the workspace pins.
