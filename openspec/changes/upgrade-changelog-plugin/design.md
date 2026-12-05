## Context

As read from `workspaces/changelog`:

- `plugins/changelog` (frontend, `1.0.4`): `plugin.ts` uses `createPlugin` with one
  API factory (`changelogApiRef` → `ChangelogClient`, deps `discoveryApiRef`,
  `fetchApiRef`) and two lazy `createComponentExtension`s. `routes.ts` defines one
  `createRouteRef` that no page uses. Components: `EntityChangelogCard`,
  `EntityChangelogContent`, `ChangelogSmallTable` (MUI `Button`, `Dialog`, `Grid`
  + core `Table`), `ChangelogFullTable` (core `Table`, `MarkdownContent`),
  `ChangelogAnnotationsEmptyState` (MUI).
- Public surface (`src/index.ts`): the two extensions, `semverParser`,
  annotation constants and helpers, and the types `EntityChangelogProps`,
  `ChangelogAction`, `ChangelogProps`. The `parser` prop is the only extension
  point adopters use.
- `plugins/changelog-backend`: new backend system already. Routes in `router.ts`,
  reading through `coreServices.urlReader`.
- `packages/app` is a classic app (`createApp` from `@backstage/app-defaults`,
  `FlatRoutes`, hand-written `EntityPage.tsx`).
- Workspace pins Backstage 1.50.3 and Yarn 4.14.1 (`chore: bump yarn version`).
  Baseline for 1.57 is `workspaces/aws` (1.57.4, merged in #272).

## Goals / Non-Goals

**Goals:**

- Workspace on 1.57.x with types, lint, tests, API and knip reports green.
- No `@material-ui/*` import left in the frontend plugin, unless BUI has no
  equivalent and the exception is recorded.
- The plugin installable on an NFS app with no adapter code.
- Existing classic-app consumers keep working without code changes.

**Non-Goals:** see `proposal.md`.

## Decisions

### Order of work: bump, then BUI, then NFS

Each step is a separate sub-issue and a separate commit group so a regression is
bisectable:

1. **Bump first.** BUI and the NFS APIs are only stable at the target version, and
   the bump alone can break the build (type changes, removed exports). Fixing that
   before a UI rewrite keeps failures attributable.
2. **BUI second.** The NFS blueprints render the same components, so the rewrite
   happens once, not once per system.
3. **NFS third.** Blueprints wrap finished components.

Considered: NFS before BUI. Rejected, because blueprints would then wrap MUI code
that is rewritten immediately after.

### Dual support through `./alpha`, legacy root unchanged

Following `plugin-new-frontend-system-support`:

- Root entry: existing exports, unchanged names and types.
- `./alpha` entry: `export default createFrontendPlugin({ pluginId: 'changelog',
  extensions: [...] })`, with `info`/route refs from
  `@backstage/frontend-plugin-api`.
- `package.json` gains `exports` / `typesVersions` for `./alpha`, written by
  `yarn fix --publish` rather than by hand.

Rejected: full migration (`plugin-full-frontend-system-migration`). It removes
exports with no known consumer list. Rejected: a separate `-nfs` package, since
the repository convention (and the skill) is one package, two entry points.

### Extensions in the NFS plugin

| Extension                     | Blueprint                | Notes                                                                                             |
| ----------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------- |
| `api:changelog`               | `ApiBlueprint`           | Same factory as today (`discoveryApiRef`, `fetchApiRef`).                                         |
| `entity-card:changelog`       | `EntityCardBlueprint`    | Filter `isChangelogAvailable`, so the card is absent without the annotation instead of empty.     |
| `entity-content:changelog`    | `EntityContentBlueprint` | Path `changelog`, title "Changelog", same filter.                                                 |

The `parser` prop has no NFS equivalent at the extension level. It is exposed as
an extension config option only if it can be expressed as data. A function cannot,
so NFS adopters who need a custom parser wrap the exported component in their own
module. This limitation is documented in the README, not worked around.

The unused `rootRouteRef` is kept for the legacy plugin and not carried into the
NFS plugin, because the plugin has no page.

### BUI replacement map

| Today (MUI / core-components)            | Target                                                              |
| ---------------------------------------- | ------------------------------------------------------------------- |
| `Button`, `Dialog`, `DialogContent`      | `@backstage/ui` `Button`, `Dialog`                                  |
| `Grid`                                   | `Flex` / `Grid` from `@backstage/ui`, or CSS module                 |
| `@material-ui/icons`                     | `@remixicon/react`                                                  |
| `Table` (core-components)                | BUI `Table` if it covers sort and pagination used today; else kept |
| `MarkdownContent` (core-components)      | Kept. No BUI equivalent.                                            |
| `@mui/material/OverridableComponent` type| Removed with the icon typing it supports                           |

`ChangelogAction.icon?: any` is part of the public type. Icon values supplied by a
custom parser are MUI icon components today. BUI rendering must accept any React
component for that field, so the type does not change. If a parser-supplied MUI
icon requires `@material-ui/core` at runtime, that is the adopter's dependency,
not the plugin's.

Table: the decision is made in sub-issue 3 by checking the installed BUI version's
`Table` against the sorting and paging the two tables use. The result is recorded
in the PR. If the core table is kept, it is the single documented exception to
"no MUI", since `@backstage/core-components` still depends on it.

### Dev app

`packages/app` moves to `createApp` from `@backstage/frontend-defaults` with the
`app-frontend-system-migration` skill, using the hybrid approach if the catalog
pages still need the classic bridge. The goal is that `yarn start` loads the
plugin through `./alpha`. A second check, a classic-style mount, is covered by the
plugin's unit tests rather than by keeping two apps.

### Version and release

See open question 1 in `proposal.md`. Changesets, not manual edits, set the
version. The legacy root entry plus the major-version question are the only
adopter-visible risks.

## Risks / Trade-offs

- **Version mismatch with the request** (1.0.0 vs published 1.0.4). Mitigation:
  open question, needs a decision before release.
- **BUI is pre-1.0 in places.** Component API drift between 1.50 and 1.57 is
  possible. Mitigation: do the bump first, read the installed `@backstage/ui`
  types, not the docs.
- **Theme dependency.** A classic app without BUI styles loaded will render
  unstyled components. Mitigation: document the requirement in the README and the
  changeset.
- **Test library age.** `@testing-library/react` 12 and `react` 16/17 peers are
  inconsistent with BUI's React 18 requirement. Mitigation: update to the
  workspace's current versions in sub-issue 2 and narrow the `react` peer to
  `^18` (the reason a major is proposed).
- **`yarn install` side effect.** The workspace `postinstall` runs
  `cd ../../ && yarn install`. Run workspace commands from `workspaces/changelog`
  only.

## Migration Plan

Adopters on a classic app: update the package, ensure BUI styles are loaded, no
code changes. Adopters moving to the NFS: replace the classic mounts with
`import changelog from '@alithya-oss/backstage-plugin-changelog/alpha'` in their
`features`. Rollback is a version pin.

## Open Questions

See `proposal.md`.
