# Root package.json: local vs upstream (backstage/community-plugins@main)

Upstream fetched fresh from raw.githubusercontent.com (1750 bytes). The local clone `.tmp/community-plugins/main` is an empty directory, so it was not usable.

## Summary

Scripts, engines, packageManager, type, prettier, and the set of lint-staged globs are **identical** to upstream. Fork renaming accounts for 2 differences. Everything else is dependency drift: the local root is on the old toolchain (ESLint 8, Prettier 2, ts-morph 21, etc.), upstream has moved to ESLint 10 / Prettier 3. The upstream migration also needs `eslint.root.config.mjs`, which does not exist locally. This one needs a user decision.

## Fork renaming (not substantive)

- `name`: `@alithya-oss/backstage-plugins` vs `@backstage-community/plugins`
- `repository`: `git@github.com:alithya-oss/backstage-plugins.git` vs `git@github.com:backstage/community-plugins.git`

(`@backstage-community/cli` devDependency is the same in both: `portal:./workspaces/repo-tools/packages/cli`.)

## Identical sections

version 0.0.0, private, type module, engines `node: 22 || 24`, packageManager `yarn@4.14.1`, all scripts (changeset, create-workspace, mui-to-bui, postinstall, prettier:check, prettier:fix), `prettier` field, no `workspaces` field in either. Same for husky (`postinstall: husky`; `.husky/pre-commit` exists locally).

## Scripts and scripts/ references

Only `mui-to-bui` references a file: `node scripts/mui-to-bui.js`. It exists locally. `create-workspace` uses `community-cli` from the portal cli package, which exists at `workspaces/repo-tools/packages/cli`.
The synced scripts/ files (working-tree changes in scripts/ci/set-release-name.js, scripts/ci/verify-lockfile-duplicates.js, scripts/list-compatibility.js, scripts/list-workspaces-for-docs.js) import only: @changesets/parse, @manypkg/get-packages, @octokit/rest, array-to-table, codeowners-utils, fs-extra, js-yaml, lodash.escaperegexp, node-fetch, semver, ts-morph (+ @backstage/\*-plugin-api in templates). All are root devDependencies locally, so nothing is missing. Version caveat: upstream scripts may expect the newer majors below (`@changesets/parse` 1.x, `@manypkg/get-packages` 3.x, `ts-morph` 28, `js-yaml` 4.2), which locally are older.

## Substantive differences

### devDependencies (local → upstream)

| Package                       | Local   | Upstream | Classification                                                                        |
| ----------------------------- | ------- | -------- | ------------------------------------------------------------------------------------- |
| @changesets/parse             | ^0.4.0  | ^1.0.0   | drift, sync                                                                           |
| @manypkg/get-packages         | ^2.2.2  | ^3.0.0   | drift, sync                                                                           |
| eslint                        | ^8.6.0  | ^10.0.0  | decision (see below)                                                                  |
| @eslint/js                    | absent  | ^10.0.1  | added with eslint 10 migration                                                        |
| globals                       | absent  | ^17.0.0  | added with eslint 10 migration                                                        |
| eslint-plugin-headers         | absent  | ^1.3.5   | added with eslint 10 migration                                                        |
| eslint-plugin-notice          | ^0.9.10 | ^1.0.0   | decision (tied to ESLint)                                                             |
| eslint-plugin-testing-library | ^6.0.0  | ^7.0.0   | decision (tied to ESLint)                                                             |
| fs-extra                      | 11.3.4  | 11.4.1   | drift, sync                                                                           |
| js-yaml                       | ^4.1.0  | ^4.2.0   | drift, sync                                                                           |
| lint-staged                   | ^16.0.0 | ^17.0.0  | drift, sync                                                                           |
| prettier                      | ^2.3.2  | ^3.0.0   | decision (Prettier 3 reformats; also workspaces use `@backstage/cli/config/prettier`) |
| ts-morph                      | ^21.0.1 | ^28.0.0  | drift, sync                                                                           |

Unchanged and equal: @backstage-community/cli, @backstage/cli ^0.32.0, @octokit/rest, @spotify/eslint-plugin, array-to-table, codeowners-utils, eslint-plugin-react, husky, lodash.escaperegexp, node-fetch, semver.
(Both sides' `@backstage/cli` value ^0.32.0 was identical in the diff.)

### resolutions

Upstream has `"resolutions": {"got": "^11.8.6"}`. Local has none. Looks like local drift, but only matters if the root lockfile resolves `got`. Low risk; sync together with the dependency bump.

### lint-staged

Upstream: `eslint --config eslint.root.config.mjs --no-warn-ignored --fix`. Local: `eslint --fix`. Local repo has `.eslintrc.cjs` (legacy config) and **no `eslint.root.config.mjs`**. This is coupled to the ESLint 10 flat-config migration. Taking this line alone would break the pre-commit hook; keeping ESLint 8 and the old line is self-consistent.

### Needs a user decision

The ESLint 8→10 / Prettier 2→3 group (eslint, @eslint/js, globals, eslint-plugin-headers, eslint-plugin-notice, eslint-plugin-testing-library, prettier, the lint-staged command, and the missing `eslint.root.config.mjs`). It is an all-or-nothing migration that also reformats code and touches ESLint/Prettier config, which the repo rules say not to change unless requested. Whether the fork follows upstream is a policy choice. Whether the fork's own lockfile/workspaces hold up is not verified here.

### Likely drift to sync (low risk)

@changesets/parse, @manypkg/get-packages, ts-morph, js-yaml, fs-extra, lint-staged, got resolution. These match the newer scripts/ just synced. Check that `yarn.lock` at root exists and installs after bumping (not tested).

## Recommendations (nothing implemented)

1. Treat the non-ESLint/Prettier dependency bumps as drift and sync them if the synced scripts need them (run the scripts to confirm).
2. Ask the user whether to adopt the ESLint 10/Prettier 3 migration; if yes, bring `eslint.root.config.mjs` along with the package.json changes in one step, otherwise leave them.
3. Keep `name` and `repository` as fork values.
