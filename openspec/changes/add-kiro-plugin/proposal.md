## Why

Kiro administrators cannot show developers, group owners and managers how many Kiro
credits they have used, how close they are to their limit, or whether they are billing
overage. Today that information lives in the Kiro console and in CSV files in S3.
Backstage already knows who users and groups are, so it is the natural place for a
usage cockpit: a user sees their own consumption, a manager sees their group, and an
administrator sees the whole organization.

## What Changes

- A new workspace `workspaces/kirodotdev` with three packages, modelled on the Copilot
  community plugin:
  - `kiro-common`: permissions, shared types and API schema.
  - `kiro-backend`: ingests Kiro usage reports from S3 on a scheduler, stores daily
    aggregates in the Backstage database, evaluates alarms and serves a REST API.
  - `kiro`: frontend on the new frontend system with Backstage UI (BUI).
- Frontend surfaces:
  - A **Kiro** tab on `User` entity pages: credits used, limit (budget), overage alarm,
    subscription tier, and a histogram.
  - A **Kiro** tab on `Group` entity pages: the same content aggregated over the group,
    plus a per-member breakdown.
  - A **Kiro** sidebar item and page: the same content for the whole organization.
  - Histograms offer daily, weekly, monthly, quarterly (3 months) and semester
    (6 months) periods.
- The Backstage permission framework is part of the first delivery. Permissions are
  defined first and gate every backend route and every UI surface, including the sidebar
  page.
- Budgets and overage limits stay defined in AWS Kiro. Backstage only displays them.
  Alarms are shown inside Backstage only (banner and badge). There is no email or Slack
  notification.
- A Backstage `User` is matched to a Kiro user by email, or by the part of the email
  before `@`.
- `workspaces/kirodotdev/docs/aws-setup.md` documents every administrator action on the
  AWS side, step by step.

## Data source decision

**Chosen: the Kiro CSV user activity report exported to Amazon S3.** The backend reads
it with a read-only IAM role.

Facts taken from the current Kiro documentation
([Monitor per-user activity](https://kiro.dev/docs/enterprise/monitor-and-track/user-activity/),
[CSV reports](https://kiro.dev/docs/enterprise/monitor-and-track/user-activity/csv/)):

- Each day at 02:00 UTC Kiro writes the previous day's activity to
  `s3://<bucket>/<prefix>/AWSLogs/<accountId>/KiroLogs/user_report/<region>/<yyyy>/<mm>/<dd>/00/<clientType>_<accountId>_user_report_<timestamp>.csv`,
  one file per client type, one row per user per day.
- Relevant columns: `Date`, `UserId`, `User_Email`, `Client_Type`, `Credits_Used`,
  `Usage_Limit`, `Overage_Enabled`, `Overage_Cap`, `Overage_Credits_Used`,
  `Subscription_Tier` (`PRO`, `PRO_PLUS`, `PRO_MAX`, `POWER`, `POOLING`),
  `Total_Messages`, `Chat_Conversations`, `New_User`, plus per-model credit columns.
- Model and tool columns are dynamic, so the parser reads columns by header name, never
  by position.
- The reports contain no prompts, responses or code. They do identify individual users,
  so access to the data needs gating, which the permission framework provides.

This covers every acceptance criterion of ALYAOSS-65:

| Need | Report column |
| --- | --- |
| Credit consumption | `Credits_Used`, per-model credit columns |
| Budget | `Usage_Limit` (credit limit), `Overage_Cap` |
| Overage alarm | `Overage_Enabled`, `Overage_Credits_Used`, `Overage_Cap` |
| Subscription attribution | `Subscription_Tier`, `ProfileId` |
| Histogram by period | daily rows aggregated by the backend |
| User mapping | `User_Email` |

### Alternatives considered

- **OpenTelemetry daily metrics** (`kiro.daily.*`): same data as the CSV, but it needs an
  OTLP collector that Backstage would have to run or query. It adds infrastructure and
  is not available in AWS GovCloud (US). Rejected.
- **OpenTelemetry real-time events**: fresher data, but only in US East (N. Virginia)
  and Europe (Frankfurt), and per-request volume that the cockpit does not need.
  Rejected.
- **Cost and Usage Report 2.0 with Athena**: carries cost detail, not per-user budget
  fields, and needs a heavier AWS setup. Kept as a possible later source for cost in
  currency.
- **Kiro admin API**: no documented API exposes per-user usage. Not usable.
- **Manual CSV upload**: no ongoing freshness. Rejected.

### Gaps and risks

- **Latency.** Data is one day behind (written at 02:00 UTC for the previous day).
  The UI must show the date of the last ingested report.
- **No budget object.** There is no export of "budgets" as such. The effective budget
  per user is `Usage_Limit`, or `Overage_Cap` when overage is enabled. A shared-pool
  user (`POOLING`) has `Usage_Limit` of `999999`, meaning no individual limit. The
  design must display that case as "pooled" rather than as a real limit.
- **No group or organization budget** in the export. Group and global budgets are sums
  of member limits, computed by Backstage. Pooled members are excluded from those sums.
- **Billing cycle.** The report does not state the cycle boundary, so the "current
  period" for credits and alarms needs an assumption (calendar month in UTC) to confirm
  in Design.
- **Single account and region.** Kiro does not support cross-account buckets. Users
  subscribed in several AWS accounts need one bucket and one configured source each.
  The bucket must be in the region of the Kiro profile.
- **Silent failures.** Kiro does not notify on delivery failure. The backend must expose
  the last successful ingestion date and warn when it is stale.
- **Identity.** Email may be missing: with an external identity provider that has no
  email, `User_Email` holds the user name. Matching by the part before `@` can collide
  between users. Design must define precedence and collision handling.
- **Retention.** Backstage stores per-user data, so retention and access follow the
  same privacy expectations as the S3 bucket.
- **Legacy report.** Kiro also writes a legacy report under `by_user_analytic`. It is
  out of scope.

## AWS-side prerequisites (summary)

Detailed, copy-pasteable steps go in `workspaces/kirodotdev/docs/aws-setup.md`.

1. Create an S3 bucket with a prefix, in the region of the Kiro profile and in the
   account where users are subscribed.
2. Attach the bucket policy that lets the `q.amazonaws.com` service principal call
   `s3:PutObject`, restricted by `aws:SourceAccount` and `aws:SourceArn`.
3. Turn on the CSV report in the Kiro console. The first file appears at the next
   02:00 UTC.
4. Create a read-only IAM policy (`s3:ListBucket` on the prefix, `s3:GetObject` on
   `.../KiroLogs/user_report/*`, `kms:Decrypt` if the bucket uses a customer-managed
   key) and attach it to a role or identity the Backstage backend can assume. No
   long-lived access keys in configuration.
5. Set limits and overage in Kiro: per-user credit limits, overage enabled or not and
   its cap. Backstage reads these, it does not change them.
6. Add the Backstage configuration keys (bucket, prefix, region, account ID, schedule,
   role) to `app-config.yaml`.

## Capabilities

### New Capabilities

- `kiro-permissions`: permission definitions and enforcement.
- `kiro-usage-ingestion`: S3 report ingestion, storage and user mapping.
- `kiro-backend-api`: REST API over stored usage.
- `kiro-user-tab`, `kiro-group-tab`, `kiro-sidebar-page`: the three UI surfaces.
- `kiro-overage-alarm`: budget and overage alarm shown in Backstage.
- `kiro-usage-histogram`: the five histogram periods.
- `kiro-aws-setup-docs`: the AWS administrator guide.

### Modified Capabilities

None.

## Impact

- Code: new workspace `workspaces/kirodotdev` (`kiro`, `kiro-backend`, `kiro-common`,
  local `app` and `backend` packages), new changeset, workspace CI configuration.
- Dependencies: `@aws-sdk/client-s3`, a CSV parser, `@backstage/ui`,
  `@backstage/plugin-permission-*`, no other external services.
- Operations: Backstage database gains tables for daily usage and ingestion state.
  The backend needs an AWS identity with read access to the report bucket.
- Security: per-user usage is personal data. All access is gated by permissions and the
  IAM role is read-only.

## Design

**Design is needed.** The decisions that remain open (storage schema, API contract,
permission set, user matching and collisions, billing cycle assumption, alarm
thresholds, configuration schema, IAM and S3 layout, pooled users) are non-trivial and
are covered by the Design step (`design.md`, ALYAOSS-68).
