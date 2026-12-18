## Why

Teams that keep architecture diagrams as code (D2, LikeC4) next to their
documentation cannot publish them through TechDocs without friction:

- `mkdocs-d2-plugin` renders D2 fences and `![](x.d2)` images at **build time**
  into inline SVG. It needs the `d2` binary (>= 0.6.3) on the generator host.
- `mkdocs-likec4` replaces `likec4-view` fences with LikeC4 web components and
  injects a `<script>` that defines them. It needs the `likec4` CLI (Node) and
  `graphviz` at build time.
- TechDocs sanitizes the generated HTML in the reader. It removes `<script>`
  tags and iframes whose host is not allow-listed, and serves `.html` files as
  `text/plain`. The LikeC4 output therefore reaches the page as inert custom
  elements. The D2 output depends on what the sanitizer keeps of the inline SVG
  and has not been verified (see Open questions).
- The only working example we have is an app-local module
  (`agent-substrate-demo`, `packages/app/src/modules/likec4`, a `LikeC4Addon`
  that loads the generated script from the TechDocs site and mounts the viewer
  in a sandboxed `srcdoc` iframe). It cannot be reused by other portals.
  The Mermaid addon `johanneswuerbach/backstage-plugin-techdocs-addon-mermaid`
  shows the packaging we want: a reusable TechDocs addon.

The user request (ALYAOSS-73) is a new workspace named `architecture-as-code`
with plugins (one per language) that integrate `mkdocs-d2-plugin` and `mkdocs-likec4` into
TechDocs.

## What Changes

- **Create the workspace `workspaces/architecture-as-code`** as an independent
  Backstage workspace (own `package.json`, `yarn.lock`, `backstage.json`,
  `.changeset/`, `tsconfig.json`, dev app), following the layout of the other
  workspaces in this repository and pinned to the same Backstage release as
  `workspaces/aws`.
- **Add two independent frontend plugins**, each a TechDocs addon, one per
  MkDocs plugin, so an adopter installs only what its docs use:
  - **D2 addon** (integrates `mkdocs-d2-plugin`): keep the generated SVG
    visible and usable (sizing, theme, no overflow) inside the reader's
    sanitized shadow DOM. The reader removes the SVG's `<style>`, so the addon
    restores the D2 theme colours (see `design.md`).
  - **LikeC4 addon** (integrates `mkdocs-likec4`): load the generated web
    component script for the current entity from the TechDocs site
    (authenticated), once per page, and size the elements. The full LikeC4 viewer in a
    sandboxed frame is not part of this change (see `design.md`).
  - **The new frontend system (NFS) is the default.** The root entry point of
    each package exports the NFS plugin (`createFrontendPlugin`). The old
    frontend system is **legacy**: it is exported from a `legacy.ts` entry
    point (`./legacy`) as a classic TechDocs addon, and is the only part that
    may be removed in a later major. No `./alpha` split (upstream ships its addon
    modules from `./alpha`; here NFS is the default, so they live at the root).
    The exact addon blueprint available at the pinned TechDocs version is
    checked in Design.
  - The two packages share no runtime dependency on each other. Code that would
    be common (for example sizing helpers) is duplicated or deferred, not put in
    a shared package, unless Design shows a real need.
- **Document the generator prerequisites** (Python, `mkdocs-d2-plugin`,
  `mkdocs-likec4`, the `d2` binary, Node and the `likec4` CLI, `graphviz`) and a
  `mkdocs.yml` snippet. The plugin does not install or run them.
- **Document each plugin's architecture** under
  `workspaces/architecture-as-code/docs/` (one page per plugin, plus an index),
  and store the LikeC4 diagrams (model and views) in
  `workspaces/architecture-as-code/docs/architecture/c4/`. This follows
  `workspaces/aws/docs/architecture/c4`. The docs are themselves a TechDocs
  site, so they exercise the plugins.
- **Ship an example**: a small docs site with a D2 diagram and a LikeC4 model
  with views, used as a fixture and as documentation (sibling sub-issues).
- **Release** with a changeset, README, and generated `report.api.md` and
  per-entry-point API reports, and knip reports.

### Decisions assumed in this proposal

These come from the parent issue and are open to correction on review.

- **D2 and LikeC4 are separate plugins** (review decision on this issue), not
  one plugin with switchable renderers.
- The **MkDocs build stays outside Backstage** (CI or the TechDocs generator in
  `techdocs.builder: external`, or the local generator image). No Backstage
  backend module is added.
- Frontend plugin only, built on `@backstage/ui` where it needs UI, and
  `@backstage/plugin-techdocs-react` for addon APIs.

### Non-goals

- Running `mkdocs`, `d2` or `likec4` from Backstage, or building a custom
  TechDocs generator image beyond documenting its requirements.
- Editing diagrams in Backstage.
- Other diagram languages (Mermaid, PlantUML, Structurizr) or forking
  `mkdocs-d2-plugin` / `mkdocs-likec4`.
- A catalog entity page card or a catalog provider derived from LikeC4 models.
- Backend changes, permissions, or new catalog annotations.
- Migrating existing workspaces.

## Capabilities

### New Capabilities

- `architecture-as-code/workspace`: the workspace layout, framework pin, and
  verification gates.
- `architecture-as-code/d2-rendering`: how D2 diagrams generated by
  `mkdocs-d2-plugin` appear in the TechDocs reader (D2 plugin).
- `architecture-as-code/likec4-rendering`: how LikeC4 views generated by
  `mkdocs-likec4` appear in the TechDocs reader (LikeC4 plugin).
- `architecture-as-code/configuration`: adopter-facing configuration and
  installation of each addon, independently.
- `architecture-as-code/error-handling`: what the reader shows when a diagram
  or script cannot be loaded, per plugin.

### Modified Capabilities

None. `openspec/specs/` has no architecture or TechDocs capability.

## Design

**A `design.md` is required** (sub-issue Design). Decisions to settle there:
addon versus app module, the NFS addon extension and the `./legacy` entry, sanitizer behaviour for D2 SVG,
LikeC4 render mode (web component versus sandboxed viewer frame), authenticated
script loading, security, and test strategy.

### Open questions for the reviewer

Settled in `design.md`: the reader keeps the D2 inline SVG but removes its
`<style>`, so the addon restores the theme colours. The LikeC4 elements are
removed unless `techdocs.sanitizer.allowedCustomElement*RegExp` is configured, so
the LikeC4 addon is not configuration-free. Open questions are listed in
`design.md`.

### Settled by review

- **Naming** follows the TechDocs Addons documentation and ADR011 (plugin
  package structure): an addon is an optional module of the TechDocs frontend
  plugin, so packages are named `x-module-<name>` with `x` = `techdocs`, under
  the repository prefix `@alithya-oss/backstage-plugin-`:
  - `@alithya-oss/backstage-plugin-techdocs-module-addon-d2`, in
    `plugins/techdocs-module-addon-d2/`
  - `@alithya-oss/backstage-plugin-techdocs-module-addon-likec4`, in
    `plugins/techdocs-module-addon-likec4/`
  - Directory names match the package names (after the scope prefix).
  - NFS addon module exports follow the upstream pattern
    `techDocs<Name>AddonModule` (`techDocsD2AddonModule`,
    `techDocsLikeC4AddonModule`), created with `createFrontendModule` for
    plugin `techdocs`. Legacy addons are exported from `legacy.ts` as
    `D2Addon` and `LikeC4Addon`, created with `createTechDocsAddonExtension`
    and registered at the `Content` location.
  - Named exports only (ADR003).

- NFS by default, old system as legacy (`legacy.ts`).
- Both plugins and the workspace are licensed **Apache-2.0**. `mkdocs-d2-plugin`
  (MIT) and `mkdocs-likec4` (Apache-2.0) are not bundled.

## Impact

- New `workspaces/architecture-as-code/` (workspace root files, `plugins/<d2 addon>`, `plugins/<likec4 addon>`,
  `packages/app`, `.changeset/`, `docs/` with `docs/architecture/c4/`).
- Root-level: workspace registration where the repository lists workspaces (CI
  matrix, `CODEOWNERS`, README), to be found in the Apply 1/4 sub-issue.
- `openspec/changes/add-architecture-as-code-techdocs/` and, after archive,
  `openspec/specs/architecture-as-code/`.
- **Adopters**: install the addon(s) they need in their app, add the matching MkDocs plugin(s) and
  their binaries to the generator environment, and add the plugins to
  `mkdocs.yml`. Existing TechDocs sites are unaffected until they do.
