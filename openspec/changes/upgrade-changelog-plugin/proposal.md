## Why

The `changelog` workspace is behind the rest of the repository and behind the
framework's direction:

- `workspaces/changelog/backstage.json` pins **1.50.3**. `workspaces/aws` is on
  **1.57.4**.
- `@alithya-oss/backstage-plugin-changelog` renders with `@material-ui/core`,
  `@material-ui/icons` and `@material-ui/lab` (`ChangelogSmallTable`,
  `ChangelogAnnotationsEmptyState`, `EntityChangelogCard`,
  `EntityChangelogContent`), plus a stray `@mui/material` type import in
  `ChangelogSmallTable.tsx` that is not a declared dependency.
- The plugin is old-frontend-system only: `createPlugin` and
  `createComponentExtension`, with no `createFrontendPlugin` entry. An app on the
  new frontend system cannot install it without a compatibility wrapper.
- The workspace dev app (`packages/app`) uses `createApp` from
  `@backstage/app-defaults` and a hand-written `EntityPage.tsx`, so the plugin
  cannot be exercised on the new frontend system locally.

The user request is to upgrade to Backstage 1.57.x, migrate to Backstage UI (BUI)
and the New Frontend System (NFS), and release as "v1.0.0".

## What Changes

- **Bump the workspace to Backstage 1.57.x** (target: the same release as
  `workspaces/aws`, currently 1.57.4): `backstage.json`, the `backstage:^`
  protocol resolution, `yarn.lock`, and any API changes that surface in
  `yarn tsc:full`, lint or tests.
- **Migrate the plugin UI from MUI to BUI** using the `mui-to-bui-migration`
  skill: `@backstage/ui` components and CSS modules with BUI design tokens,
  `@remixicon/react` icons. `@material-ui/*` is removed from
  `plugins/changelog/package.json`. Where BUI has no equivalent (the table and
  `MarkdownContent` from `@backstage/core-components` are the candidates), the
  decision is recorded in `design.md` and the leftover is isolated.
- **Add New Frontend System support** using the
  `plugin-new-frontend-system-support` skill: a `createFrontendPlugin` with an
  `ApiBlueprint` for `changelogApiRef`, an `EntityCardBlueprint` and an
  `EntityContentBlueprint`, exposed from the `./alpha` entry point.
- **Keep the old-system exports** (`EntityChangelogCard`, `EntityChangelogContent`,
  `semverParser`, annotation helpers, types) from the root entry. See decision
  below.
- **Migrate the dev app** (`packages/app`) to the NFS so the plugin runs under
  `yarn start` on the new system.
- **Release** with changesets for both packages, README and docs updates,
  regenerated `report.api.md` / `report-alpha.api.md` / knip reports.

### Decisions settled here

**Old-system support is kept for this release.** The package is published and
adopters we cannot enumerate mount `EntityChangelogContent` and
`EntityChangelogCard` in a classic `EntityPage.tsx`. Removing them is a breaking
change with no migration signal yet. The root entry therefore stays as is
(re-implemented on BUI), and the NFS plugin ships from `./alpha` following the
dual-support skill. Dropping the legacy surface, and promoting the NFS plugin to
the default export, is deferred to a later major. The PR description records this
as the parent issue asks.

**The backend package changes only by version bump.** `changelog-backend` is
already a `createBackendPlugin` on the new backend system with core services. It
gets the framework bump and a changeset, no behaviour change.

### Open questions for the reviewer

1. **Version number.** The request says "v1.0.0", but both packages are already
   published at **1.0.4** (`CHANGELOG.md` shows 1.0.0 shipped long ago), so 1.0.0
   cannot be released again. This proposal assumes **2.0.0** for both packages,
   because narrowing the `react` peer range and replacing the MUI look and feel
   are adopter-visible. Alternatives: 1.1.0 (if no peer narrowing and the visual
   change is considered non-breaking), or no version change beyond what
   changesets computes. Needs a decision before sub-issue 5.
2. **"opensec"** in the request is read as **OpenSpec**. Confirm.
3. **Legacy support horizon.** Confirm that keeping the old-system exports is
   acceptable, or that this release may drop them (which would make 2.0.0
   mandatory and remove the `./alpha` split).

### Non-goals

- New features, new annotations, or changes to the parser contract
  (`semverParser`, `ChangelogProps`).
- Backend API changes.
- Migrating the backend to the OpenAPI tooling.
- Retiring the old-system exports.

## Capabilities

### New Capabilities

- `changelog/entity-surfaces`: what the entity card and entity content show for a
  component, how they react to the changelog annotation, and that they are built
  on BUI.
- `changelog/frontend-system-support`: how the plugin is consumed from an app on
  the new frontend system and on the classic one, and which entry points carry
  which.
- `changelog/workspace-baseline`: the framework version the workspace pins and the
  verification gates (types, lint, tests, API and knip reports) it must pass.

### Modified Capabilities

None. `openspec/specs/` holds only `mcp-chat`.

## Impact

- `workspaces/changelog/backstage.json`, `yarn.lock`, root `package.json`
  (`@backstage/cli`-adjacent tooling versions, `resolutions` for
  `@types/react`).
- `workspaces/changelog/plugins/changelog`: `package.json` (drop `@material-ui/*`,
  `@types/fs-extra`; add `@backstage/ui`, `@backstage/frontend-plugin-api`,
  `@remixicon/react`; `./alpha` export; peer ranges), `src/components/**`,
  new `src/alpha.tsx` or equivalent, `src/plugin.test.ts`, `README.md`,
  `report.api.md`, new `report-alpha.api.md`.
- `workspaces/changelog/plugins/changelog-backend`: version bump only.
- `workspaces/changelog/packages/app`: moved to the NFS.
- `.changeset/` entries for both packages. Release itself is by CI.
- **Adopters**: classic-system apps keep the same import names. They gain
  `@backstage/ui` as a transitive requirement, so their app needs a BUI theme
  stylesheet loaded. NFS apps can install the plugin with no wrapper.
