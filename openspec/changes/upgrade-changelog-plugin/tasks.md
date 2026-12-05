Requirement references are to `specs/changelog/workspace-baseline/spec.md`,
`specs/changelog/entity-surfaces/spec.md` and
`specs/changelog/frontend-system-support/spec.md`. Commands run from
`workspaces/changelog`, and every test run is prefixed with `CI=true`.

Groups 1 to 4 map to sub-issues ALYAOSS-60 to ALYAOSS-63 of the parent ALYAOSS-58.
They are ordered: do not start a group before the previous one is green.

## 1. Bump to Backstage 1.57.x (ALYAOSS-60)

Covers _Pinned framework version_ and _Verification gates_.

- [ ] 1.1 Bump `backstage.json` to the 1.57.x release used by `workspaces/aws`
      and let the workspace resolve `backstage:^` against it. Run `yarn install`.
- [ ] 1.2 Update test-time dependencies to React 18 compatible versions
      (`@testing-library/react`, `@testing-library/jest-dom`) in
      `plugins/changelog`, and narrow the `react` peer to `^18`.
- [ ] 1.3 Run `yarn fix --publish`, then `yarn dedupe`. Commit `yarn.lock`.
- [ ] 1.4 Fix what `yarn tsc:full` reports, then `yarn lint:all`, then
      `CI=true yarn test:all`. Verify all three exit 0.
- [ ] 1.5 Add a changeset for both packages (framework bump).

## 2. MUI to BUI (ALYAOSS-61)

Covers _Entity card_, _Entity content_, _Empty state_ and _No MUI at runtime_.

- [ ] 2.1 Inventory every `@material-ui/*` and `@mui/*` import in
      `plugins/changelog/src`, and check the installed `@backstage/ui` types for
      `Button`, `Dialog`, `Table`, layout components. Record the table decision.
- [ ] 2.2 Rewrite `ChangelogAnnotationsEmptyState`, `ChangelogSmallTable` and
      `ChangelogFullTable` on BUI with CSS modules and design tokens.
- [ ] 2.3 Replace icons with `@remixicon/react`. Keep `ChangelogAction.icon` typed
      as before.
- [ ] 2.4 Add `@backstage/ui` and `@remixicon/react`; remove `@material-ui/*` and
      `@types/fs-extra`. `yarn fix --publish`, `yarn dedupe`.
- [ ] 2.5 Add component tests: card with and without annotation, dialog opening a
      version, full table rendering parsed markdown. Verify with `CI=true yarn
      test plugins/changelog`.
- [ ] 2.6 Changeset for the frontend package.

## 3. New Frontend System support (ALYAOSS-62)

Covers _NFS installation_, _Entity filtering_ and _Classic compatibility_.

- [ ] 3.1 Add `@backstage/frontend-plugin-api` and `@backstage/plugin-catalog-react`
      alpha usage; add the `./alpha` entry point. `yarn fix --publish`.
- [ ] 3.2 Implement `createFrontendPlugin` with `ApiBlueprint`,
      `EntityCardBlueprint`, `EntityContentBlueprint`, filtered on the changelog
      annotation.
- [ ] 3.3 Test the NFS plugin with the frontend test utilities: extensions exist,
      absent without annotation, present with it.
- [ ] 3.4 Verify the root entry still exports every name listed in
      _Classic compatibility_, via `report.api.md` diff.
- [ ] 3.5 Move `packages/app` to the NFS (use `app-frontend-system-migration`).
      Verify the card and tab render in the dev app with a sample entity from
      `examples/`.
- [ ] 3.6 `yarn tsc && yarn build:api-reports:only`, then
      `yarn build:api-reports:only --ci`; generate knip reports. Commit reports.
- [ ] 3.7 Changeset for the frontend package.

## 4. Release (ALYAOSS-63)

Covers _Release readiness_.

- [ ] 4.1 Resolve the version question with the reviewer, then make the changesets
      match (major vs minor).
- [ ] 4.2 Update `plugins/changelog/README.md` and `docs/`: BUI styles
      requirement, NFS installation, classic installation, the `parser`
      limitation on NFS.
- [ ] 4.3 Run the full gate: `yarn fix --check`, `yarn dedupe --check`,
      `yarn tsc:full`, `yarn lint:all`, `CI=true yarn test:all`,
      `yarn prettier:check`.
- [ ] 4.4 Open the PR with the old-system-support decision in the description.
      Do not run `yarn build`, `changeset version` or `changeset publish`.
