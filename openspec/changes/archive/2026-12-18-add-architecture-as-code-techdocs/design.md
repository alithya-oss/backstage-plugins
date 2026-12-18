## Context

`mkdocs-d2-plugin` and `mkdocs-likec4` produce their diagrams while MkDocs builds
the site. What the reader shows is what survives the TechDocs reader. The facts
below were checked against `backstage/backstage` (`master`), the two MkDocs
plugins, and the working app-local module in `agent-substrate-demo`
(`workspaces/backstage/packages/app/src/modules/likec4` and
`workspaces/backstage/techdocs-likec4/README.md`).

**Reader sanitizer** (`plugins/techdocs/src/reader/transformers/html/transformer.ts`).
Every page goes through DOMPurify with `FORBID_TAGS: ['style']`, `ADD_TAGS` limited
to `link`/`meta` (plus `iframe` only when `techdocs.sanitizer.allowedIframeHosts`
is set), and `CUSTOM_ELEMENT_HANDLING` taken from
`techdocs.sanitizer.allowedCustomElementTagNameRegExp` and
`allowedCustomElementAttributeNameRegExp`. Addons run **after** this step, on the
sanitized shadow DOM. An addon cannot recover anything the sanitizer removed.

I ran the same options through DOMPurify 3 on real plugin output:

| Input                                          | Result                                                                                                                             |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| D2 SVG produced by `d2` v0.11.0 (`a -> b`)     | `<svg>` kept. The `<style>` element inside it is removed.                                                                          |
| `<likec4-view view-id="index" browser="true">` | Removed entirely, unless the tag-name regexp matches. With `^likec4-view$` and an attribute regexp it is kept with its attributes. |
| `<script src=...>` injected by `mkdocs-likec4` | Removed.                                                                                                                           |

**D2 output.** `mkdocs-d2-plugin` inlines `<div class="d2"><svg>...</svg></div>`
(fence) or replaces `<img src="x.d2">` with the same div (image). With a
`dark_theme` it emits both `div.d2-light` and `div.d2-dark`; the plugin's
`mkdocs_d2_plugin.css` hides one of them from `data-md-color-scheme`. In the `d2`
SVG, all theme colours are CSS classes (`fill-N1`, `stroke-B1`, `text-bold`) defined
in the SVG's own `<style>`, together with the embedded font (`@font-face`,
base64). Only colours set explicitly in the `.d2` source stay as inline
attributes. After sanitizing, the structure is intact but the diagram has no theme
colours and no D2 font. This answers open question 1 of the proposal.

**LikeC4 output.** `mkdocs-likec4` replaces a `likec4-view` fence with
`<likec4-view view-id=...>` (root project) or `<{project}-view ...>`, and injects a
`<script>` that defines the elements. It writes the script to
`assets/mkdocs_likec4/likec4_views.js` (or `likec4_views_{project}.js`) in the
built site, about 2.8 MB. The element has no size of its own and the site's
`extra_css` does not reach it in the shadow DOM.

**TechDocs generator.** `techdocs-node` removes MkDocs plugins that are not in its
allow-list (`techdocs-core`, `search`, `redirects`, `group`, ...). `d2` and
`likec4` need `techdocs.generator.mkdocs.dangerouslyAllowAdditionalPlugins`. The
plugin name in `mkdocs.yml` is `d2` and `likec4` (the PyPI name `mkdocs-likec4`
is rejected by MkDocs).

**Addon API (new frontend system).** `@backstage/plugin-techdocs-react/alpha`
exports `AddonBlueprint` (kind `addon`, attaches to `api:techdocs/addons` input
`addons`), taking `TechDocsAddonOptions` (`name`, `location`, `component`). The
`agent-substrate-demo` module wraps it in `createFrontendModule({ pluginId:
'techdocs', ... })`. Classic apps use `createTechDocsAddonExtension` from
`@backstage/plugin-techdocs-react`. Both use `useShadowRootElements` and
`useTechDocsReaderPage` to reach the page.

## Goals / Non-Goals

**Goals:**

- Two independent packages; installing one never requires the other.
- D2 diagrams readable (colours, contrast, size) in light and dark themes.
- LikeC4 views displayed with authenticated script loading, once per page.
- No change to the TechDocs plugin, backend, or generator image.
- Every adopter-side requirement documented and checkable.

**Non-Goals:** see `proposal.md`. Also not done here: the full LikeC4 viewer
(see Decisions).

## Decisions

### Workspace layout

```
workspaces/architecture-as-code/
  package.json  yarn.lock  backstage.json  tsconfig.json  .changeset/
  packages/app/                      # dev app (NFS), TechDocs + sample entity
  plugins/techdocs-module-addon-d2/
    src/index.ts                     # export { techDocsD2AddonModule }
    src/legacy.ts                    # export { D2Addon }
    src/module.ts  src/D2Addon.tsx  src/d2Theme.ts (generated CSS)
    report.api.md  report-legacy.api.md  knip-report.md  README.md
  plugins/techdocs-module-addon-likec4/
    src/index.ts                     # export { techDocsLikeC4AddonModule }
    src/legacy.ts                    # export { LikeC4Addon }
    src/module.ts  src/LikeC4Addon.tsx  src/lib/...
    (same reports and README)
  docs/                              # index.md, one page per plugin, mkdocs.yml
  docs/architecture/c4/              # LikeC4 model and views
  examples/                          # sample TechDocs site (D2 + LikeC4 fixtures)
```

- Copy the root files from `workspaces/aws` (same Backstage pin, 1.57.4, Yarn
  version, scripts, lint and prettier config); do not invent new config.
- `packages/app` is a dev app only (`private: true`); it uses the NFS
  `createApp` and `@backstage/plugin-techdocs`. A local TechDocs backend is
  needed for the manual checks; the dev app carries the `app-config.yaml` with
  the settings from "Adopter requirements" below.
- Each package has `backstage.role: "frontend-plugin-module"` and `pluginId: "techdocs"`
  (the role exists in `@backstage/cli-node`; `yarn new` may not offer it, in which
  case Apply 1/4 scaffolds `frontend-plugin` and edits the role, then runs
  `yarn fix --publish`).
- Entry points: `.` (NFS module) and `./legacy` (classic addon), both named
  exports only. `yarn fix --publish` generates `exports` and `typesVersions`.
  API reports: one per entry point, per `generating-backstage-api-and-knip-reports`.

### Addon, not an app module

Each package ships a TechDocs addon (an NFS frontend module for `techdocs`, plus
a classic addon in `./legacy`). The alternative, an app-local module as in
`agent-substrate-demo`, cannot be installed by other portals, so it does not meet
the request. The Mermaid addon (`johanneswuerbach/backstage-plugin-techdocs-addon-mermaid`)
confirms the packaging.

Rejected: one combined plugin with two renderers (review decision, separate
plugins); a backend module that rewrites HTML on the server (the sanitizer runs
in the browser and a server rewrite would have to bypass it); a custom TechDocs
generator image (out of scope, adopters own their build).

### Extension shape

NFS root export:

```ts
export const techDocsD2AddonModule = createFrontendModule({
  pluginId: "techdocs",
  extensions: [
    AddonBlueprint.make({
      name: "d2",
      params: {
        name: "D2",
        location: TechDocsAddonLocations.Content,
        component: D2Addon,
      },
    }),
  ],
});
```

`techDocsLikeC4AddonModule` is the same with `name: 'likec4'`. The extension name
is the key adopters use to disable the addon (`app.extensions: - addon:techdocs/d2:
{ disabled: true }`, exact id checked in Apply). Classic apps register
`<D2Addon />` / `<LikeC4Addon />` from `./legacy` under `TechDocsAddons`. Both
entry points share one component; `./legacy` only attaches it with
`createTechDocsAddonExtension`. An addon returns `null` and acts on the shadow
DOM, as the reference does.

### D2 rendering: static SVG, theme restored by the addon

Mode: static inline SVG built by MkDocs, no runtime layout and no `d2` in the
browser.

The sanitizer removes the SVG's `<style>`, so the addon adds back what is lost:

1. A stylesheet (`<style>` appended once to the shadow root, which the default
   Backstage CSP allows: `style-src 'self' 'unsafe-inline'`) that maps the D2
   theme classes to colours. It is generated at development time from the D2
   theme catalog for the two defaults, theme 0 (light) and theme 200 (dark),
   by a script kept in the package, and committed as `d2Theme.ts`. It is scoped
   under `.d2 svg` so it cannot touch other content.
2. Light/dark selection follows the Backstage theme, not `data-md-color-scheme`:
   when a page has both `.d2-light` and `.d2-dark`, the addon shows the one that
   matches the active theme; when it has only one, the stylesheet for the active
   theme is applied to it. The addon observes the theme change (no reload).
3. Sizing: the outer `<svg>` has a `viewBox` and no fixed size. The addon sets
   `width: 100%; height: auto; max-width: 100%` on `.d2 > svg` (and the same
   under `.d2-light`/`.d2-dark`).
4. Font: the embedded D2 font is lost; text uses the Backstage font. Text boxes
   were laid out for the D2 font, so labels may be slightly wider than their box.
   Accepted.

Limit, stated in the README: only D2 themes 0 and 200 get exact colours. A page
built with another `theme`/`dark_theme` id keeps legible but default-palette
colours. Colours set in the `.d2` source (inline attributes) are unaffected.

Rejected alternatives:

- _Allow `<style>` in the sanitizer_: it is not configurable (`FORBID_TAGS` is
  hard-coded), and an upstream change is out of scope.
- _Fetch the raw page HTML and read the styles back_: it re-reads content the
  reader deliberately removed, and costs a second request per page.
- _Emit `<img src="x.svg">` instead of inline SVG_: robust (the browser applies
  the SVG's own style), but it is not what `mkdocs-d2-plugin` produces; it needs
  a separate build step and defeats the integration. Kept as a documented
  workaround.
- _Dark theme from CSS `filter: invert`_: changes every hue.

### LikeC4 rendering: web component, script loaded by URL

Mode: the `likec4-view` web components generated by `mkdocs-likec4`, as in the
reference. The addon:

1. Finds `likec4-view` and `{project}-view` elements by `useShadowRootElements(['[view-id]'])`
   and keeps tags ending in `-view`. The project name must match
   `^[a-z][a-z0-9_-]*$`; anything else is ignored, so a crafted tag cannot build
   an arbitrary script URL.
2. Builds the script URL from the entity ref and `techdocsStorageApi.getStorageUrl()`:
   `{storage}/{namespace}/{kind}/{name}/assets/mkdocs_likec4/likec4_views[_{project}].js`
   (lower-cased). Pages without such elements make no request.
3. Loads it with `<script src=...>`, once per URL for the lifetime of the page
   (module-level map of promises, deleted on failure so a later page can retry).
   Loading by same-origin URL is required: the backend CSP is
   `script-src 'self'`, which refuses `blob:` scripts; the TechDocs cookie
   authenticates the request. `fetch` + `blob:` is rejected for that reason (the
   `agent-substrate-demo` README documents a production failure with it).
4. Sizes each element (`display: block; width: 100%`) and, once LikeC4 has drawn
   it, sets the height from the view's aspect ratio (wide: `auto`; tall:
   `min(85vh, 1000px)`), retrying for a bounded time (about 10 s) as the
   reference does.
5. Failure: `script.onerror` gives no status code. The addon then repeats the
   request once with `fetchApi` to read the status, and replaces each affected
   element's content with a message ("could not be loaded" for network/404,
   "access was refused" for 401/403), and logs the cause to the console. The
   extra request happens only on failure.
6. The element `color-scheme` attribute is left to `mkdocs-likec4` (`auto`
   follows the MkDocs theme palette; `color_scheme: light|dark` pins it). The
   addon does not override it. Whether `auto` follows the Backstage theme in the
   shadow DOM is verified in Apply 3/4 and recorded in the README.

**Full viewer (`likec4 build` in an iframe): not in the first release.** The
reference mounts it with `srcdoc` and `sandbox="allow-scripts allow-same-origin"`.
An `srcdoc` document shares the origin of the page, so with both flags the
sandbox gives no isolation (the framed script can remove the attribute). Dropping
`allow-same-origin` makes the origin opaque, and then the viewer cannot load its
assets with the TechDocs cookie. No sandbox configuration is both safe and
working, so the addon does not ship it. The inline views already support `browser=true`
(the LikeC4 browser popup). This changes the proposal and the spec: the "Full viewer"
requirement is removed (see Spec changes), and the capability is a candidate for a
later change if TechDocs gains a way to frame static HTML.

### Adopter requirements

An addon cannot work without these settings; they are listed in each README and
in the dev app's `app-config.yaml`.

Generator (build side, not Backstage code):

| Need              | D2                                                                    | LikeC4                                                                                                        |
| ----------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Python packages   | `mkdocs-techdocs-core`, `mkdocs-d2-plugin` (MIT)                      | `mkdocs-techdocs-core`, `mkdocs-likec4` (Apache-2.0)                                                          |
| Binaries          | `d2` >= 0.6.3                                                         | `likec4` CLI (Node; the reference needs Node >= 22.12), `graphviz` only with `use_dot: true`                  |
| `mkdocs.yml`      | `plugins: [techdocs-core, d2]`                                        | `plugins: [techdocs-core, likec4]`; one `likec4.config.json` at or above the page, or `project=` on the fence |
| `app-config.yaml` | `techdocs.generator.mkdocs.dangerouslyAllowAdditionalPlugins: ['d2']` | `... ['likec4']`                                                                                              |

When the build runs outside Backstage (`techdocs.builder: external`,
`techdocs-cli generate`), the same allow-list applies via the CLI (`--defaultPlugin`).
`dangerouslyAllowAdditionalPlugins` is instance-wide: enable only when all
TechDocs sources are trusted. This is stated in the READMEs.

Reader (`app-config.yaml`), LikeC4 only; D2 needs none:

```yaml
techdocs:
  sanitizer:
    allowedCustomElementTagNameRegExp: "^(likec4|my-project)-view$"
    allowedCustomElementAttributeNameRegExp: "^(view-id|browser|dynamic-variant|color-scheme|data-likec4-auto-scheme)$"
```

The proposal and the specs said the addons need no configuration. That holds for
D2 only. Without these keys the reader removes the `likec4-view` elements before
any addon runs, and no addon can restore them. Both keys apply to the whole
reader, so adopters who use other custom elements must merge their patterns. The
addon logs a one-time console warning when the script request succeeds but no
`likec4-view` element is present on a page whose HTML contained the mkdocs-likec4
script reference (the symptom of a missing key); the exact detection is settled
in Apply 3/4 (the script tag itself is removed, so it may reduce to documentation
only).

### Security

- Nothing is bundled or executed from the MkDocs plugins; the addons read
  generated static output only.
- The LikeC4 script is the highest-risk asset: it is code from the docs site.
  It is loaded only from the TechDocs storage URL of the current entity (built
  from the entity ref and the configured storage URL, never from page content),
  with the project segment validated. Same trust model as any TechDocs content
  that the owning team publishes. The README says so.
- No `innerHTML` with page content. Error messages are set with `textContent`.
- The D2 stylesheet is a constant string; no values come from the page.
- CSP: no new directive is needed (`script-src 'self'`, inline styles allowed
  by default). Adopters with a stricter `style-src` must allow the addon's
  `<style>`; documented.
- `dangerouslyAllowAdditionalPlugins` and the custom-element regexps widen the
  reader's trust; documented with the narrowest patterns.

### Tests

- Unit tests with the TechDocs addon test utilities
  (`@backstage/plugin-techdocs-addons-test-utils`) and Testing Library, one thorough
  test file per addon, using `screen` and `findBy*`:
  - D2: given a sanitized fixture (SVG without `<style>`), the stylesheet is added
    once, `d2-light`/`d2-dark` selection follows the theme, a page without D2 is
    unchanged, an empty `.d2` div gets no frame.
  - LikeC4: single script request for several elements, none for none, tag and
    project validation, 404 and 401/403 messages, retry after failure, no second
    definition after navigating (module-level promise map).
- Fixtures are real MkDocs output (D2 SVG; `likec4-view` HTML) generated by a
  documented script and committed, then passed through DOMPurify with the
  reader's exact options in a **contract test** so a sanitizer change that breaks
  the addons fails the suite. This requires `dompurify` as a dev dependency only.
- NFS wiring test: the module registers one `addon` extension for `techdocs`.
- Manual check (Verify step): the dev app renders `examples/` with a D2 and a
  LikeC4 page in light and dark themes, with and without the sanitizer keys.
  Automated browser tests are not added in this change.
- CI: the workspace gates in the workspace spec (`tsc`, `lint`, `test`,
  `yarn fix --check`, `yarn dedupe --check`, API and knip reports).

### Dependencies

`@backstage/frontend-plugin-api`, `@backstage/plugin-techdocs-react`,
`@backstage/core-plugin-api`, `@backstage/ui` (only for the error message
component, and only if a message needs more than text), `react`. D2 adds none
beyond these; LikeC4 adds none (the script is fetched, not imported). Dev:
`@backstage/plugin-techdocs`, `@backstage/plugin-techdocs-addons-test-utils`,
`dompurify`, test tooling already in the workspace. Versions come from
`backstage:^`. Neither package imports the other or any other workspace.

## Spec changes

Design contradicts these parts of the merged specs; Tasks and Apply must follow
this design, and the same PR updates them:

- `configuration`: "No new configuration required" becomes D2-only. LikeC4
  requires the two `techdocs.sanitizer` keys and both addons require the
  generator allow-list. README requirement lists them.
- `d2-rendering`: "Theme compatibility" now states that the addon restores theme
  colours removed by the sanitizer (themes 0 and 200 exact).
- `likec4-rendering`: "Full viewer in a sandboxed frame" is removed.
- `error-handling`: "Unsupported viewer" is removed.

## Risks / Trade-offs

- [Sanitizer changes upstream (for example `<style>` in SVG allowed, or custom
  elements allowed by default)] -> the contract test fails, the addon becomes
  redundant for that part and the stylesheet can be dropped.
- [D2 themes other than 0 and 200 look different] -> documented; extending the
  generated stylesheet is additive.
- [The LikeC4 script is ~2.8 MB and loaded per site] -> browser cache; loaded
  only on pages with views.
- [Missing sanitizer keys give a silent empty page] -> README and dev-app config
  first, console warning if detectable.
- [NFS `AddonBlueprint` is under `/alpha` in `plugin-techdocs-react`] -> pinned by
  `backstage.json`; the module is the only place that imports it.
- [Duplicated helpers across the two packages] -> accepted by the proposal.

## Migration Plan

New packages; nothing to migrate. Release by changeset, `minor` on first
version (`0.1.0`). Rollback is removing the addon from the app.

## Open Questions

1. **Package role.** Does `yarn fix` accept `frontend-plugin-module` with
   `pluginId: techdocs` for these package names? Apply 1/4 confirms; fallback is
   `frontend-plugin`.
2. **Dark theme on the D2 page.** Does the Backstage theme reach `data-md-color-scheme`
   inside the shadow DOM? The design does not depend on it, but if it does the
   plugin's own stylesheet already hides the wrong variant and the addon only
   fills gaps. Verified in Apply 2/4.
3. **LikeC4 `color-scheme="auto"` in the shadow DOM.** Verified in Apply 3/4.
4. **Full viewer.** Agree to drop it from this change (this design), or keep it
   with an explicit risk acceptance of `allow-scripts allow-same-origin`?
5. **Console warning for missing sanitizer keys.** Detectable or documentation
   only? Settled in Apply 3/4.
