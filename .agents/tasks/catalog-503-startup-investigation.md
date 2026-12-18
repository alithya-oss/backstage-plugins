# Catalog 503 "Service has not started up yet": investigation

## Summary

The 503 is permanent, not transient. The catalog plugin never starts. It fails during initialization because `core.urlReader` throws while reading the `aws` config:

```
Plugin 'catalog' startup failed; caused by Error: Failed to instantiate service 'core.urlReader' for 'catalog' because the factory function threw an error, Error: AWS integration account 957201034306 has an STS region configured, but no role name.
```

The `aws.accounts[*]` entries in the gitignored `app-config.local.yaml` have `profile` and `region` but no `roleName`. `@backstage/integration-aws-node` rejects that combination. The tracked `app-config.yaml` used to supply `aws.accountDefaults.roleName`. The user's uncommitted edit commented it out, which exposed the problem.

The catalog is not the only plugin affected. The same error also stops `techdocs` and `scaffolder`. `aws-apps-backend` fails separately on the missing `backend.platformRegion`.

## Reproduction

Port 7007 was free. The user's other backend (pid 13522, `--config app-config.production.yaml`) was not on 7007, and I did not touch it. I ran `yarn start-backend` from `workspaces/aws`, with stdin redirected from `/dev/null` and output sent to `/tmp/aws-be.log`. A first attempt with `nohup` died with an EBADF on stdin and was rerun.

Timeline, 2026-12-07 UTC, from my run:

- 02:17:28.631 `rootHttpRouter info Listening on :7007`
- 02:17:28.632 `Plugin initialization started: 'app', 'auth', 'aws-apps-backend', 'aws-genai', 'catalog', ...`
- 02:17:28.826 `Plugin 'techdocs' threw an error during startup ... Failed to instantiate service 'core.urlReader' for 'techdocs'`
- 02:17:28.833 the same error for `scaffolder`
- 02:17:28.838 `Plugin 'aws-apps-backend' threw an error during startup ... Missing required config value at 'backend.platformRegion' in 'app-config.local.yaml'`
- 02:17:28.949 `Plugin 'catalog' threw an error during startup ... core.urlReader ... AWS integration account 957201034306 has an STS region configured, but no role name.`
- 02:17:29.111 `backstage error Unhandled rejection Backend startup failed due to the following errors: ...` (lists techdocs, scaffolder, aws-apps-backend and catalog)

The process kept listening on 7007 after the "Backend startup failed" error. The HTTP router and the other plugins stay up, so the failed plugins' lifecycle middleware times out with 503.

I called the endpoints at about +1.5, +2 and +3 minutes after start. Every call returned 503:

- `/api/catalog/.backstage/actions/v1/actions`: 503, 503
- `/api/catalog/entities?limit=1`: 503, 503
- The log shows `catalog error Request failed with status 503 Service has not started up yet` for each call, the same as the user's log. This is the `createLifecycleMiddleware` timeout, which fires when the plugin's startup never completes.

I killed my backend and its yarn child processes afterwards. Nothing was left on 7007, and pid 13522 is still running.

## Why config causes it

The validation is in `node_modules/@backstage/integration-aws-node/dist/config.cjs.js`. Line 42 throws "has an STS region configured, but no role name" when an account has `region` and no `roleName`. Line 111 does the same for `accountDefaults`. The profile-and-roleName conflict check is at lines 29-32. It is the check that throws for an account that has both a `profile` and a `roleName`.

- `app-config.local.yaml` has `aws.mainAccount` (profile, region `ca-central-1`) and two `aws.accounts` entries (profile, region `ca-central-1`). None has a `roleName`.
- Before the uncommitted edit, `app-config.yaml` had `aws.accountDefaults` with `roleName: BackstageIntegration`, `partition` and `region`. I did not verify how defaults were applied, so whether the old setup passed validation is unconfirmed.
- Today `accountDefaults` is commented out in `app-config.yaml`. Each profile account reaches the validator with `region` and no `roleName`, and it throws.
- A profile account cannot be given a `roleName`. Lines 29-32 of the same file reject profile plus role name. So adding `roleName` to those entries is not a fix.

`yarn backstage-cli config:print` failing on `backend.platformRegion` is a second, separate problem. It is a required key in the `aws-apps-backend` config schema. It makes `aws-apps-backend` fail too, but it does not affect the catalog.

## Question 4: does aws-genai recover?

Not applicable while the catalog is down. `Agent.getGrantedActions` (`plugins/aws-genai-backend/src/agent/Agent.ts`, around line 190) calls `this.actions.list(...)` on every request, with no caching. `router.ts:166` calls `listTools` per request. Once the catalog starts, the next call would succeed. I could not show that, because the catalog never started. The 503 in the user's log comes from the catalog, not from aws-genai.

The user's earlier `CredentialsProviderError` in the aws-genai agent is a separate problem. It is not caused by the catalog.

## Fix options (nothing applied)

1. Make the profile accounts valid. This is the lowest-impact fix. Remove `region` from `aws.mainAccount` and `aws.accounts[*]` in `app-config.local.yaml`, or move the region to the profile in `~/.aws/config`. The validator only rejects `region` without a `roleName`. This is local-only, and no tracked file changes. Trade-off: the region has to come from the profile, so any code that reads `aws.accounts[*].region` would see nothing. Check `costInsights` and the locator before relying on it.
2. Restore `aws.accountDefaults` with a role name in `app-config.yaml`. Trade-off: the profile accounts then get a default role name, which `integration-aws-node` rejects together with `profile`. So this does not work with profile accounts.
3. Use static keys or role-based accounts (the original setup). Trade-off: this reverts the user's move to profiles and needs real role names.
4. Add `backend.platformRegion` to `app-config.yaml` or the local file. This does not fix the catalog, but it is needed for `aws-apps-backend` and for `config:print` to pass. Pick the value from the deployment's region. I did not choose one.

Recommended: option 1 plus option 4. Then rerun the backend and check that `/api/catalog/entities?limit=1` returns 200.

## Not verified

- I did not edit any config, so I did not verify that option 1 lets the catalog start. The reproduction proves the error and where it comes from, not the fix.
- I did not inspect `~/.aws/config`, per the brief.
