Requirement references are to `specs/architecture-as-code/workspace/spec.md`,
`d2-rendering/spec.md`, `likec4-rendering/spec.md`, `configuration/spec.md` and
`error-handling/spec.md`. Commands run from `workspaces/architecture-as-code`,
and every test run is prefixed with `CI=true`. Decisions are in `design.md`.

Groups 1 to 4 map to sub-issues ALYAOSS-78 to ALYAOSS-81 of the parent
ALYAOSS-73. Group 1 comes first. Groups 2, 3 and 4 depend only on group 1 and
may run in parallel, except that 3.8 and 4.1 share the LikeC4 fixture (see
there). Groups 5 and 6 are the Verify (ALYAOSS-82) and Archive (ALYAOSS-83)
steps.

## 1. Workspace and scaffolding (ALYAOSS-78)

Covers _Independent workspace_, _Framework pin_, _Package set_, _Entry points_
and _Verification gates_.

- [ ] 1.1 Create `workspaces/architecture-as-code` by copying the root files of
      `workspaces/aws` (`package.json`, `backstage.json`, `tsconfig.json`,
      lint/prettier config, scripts, Yarn version). Set the repository
      `directory` field. Keep `backstage.json` equal to the `workspaces/aws`
      version.
- [ ] 1.2 Scaffold `plugins/techdocs-module-addon-d2` and
      `plugins/techdocs-module-addon-likec4` with `yarn new` (scope
      `@alithya-oss`, package names
      `@alithya-oss/backstage-plugin-techdocs-module-addon-d2` and
      `...-likec4`). Set `backstage.role` to `frontend-plugin-module` with
      `pluginId: techdocs`; if `yarn fix` rejects it, keep `frontend-plugin`
      and record the result (design, open question 1). Set license Apache-2.0.
- [ ] 1.3 In each package create `src/index.ts` (NFS module, named export
      `techDocsD2AddonModule` / `techDocsLikeC4AddonModule`) and
      `src/legacy.ts` (`D2Addon` / `LikeC4Addon`), as stubs that register an
      addon for the `Content` location. Add the Apache 2.0 header with the
      current year to every new source file.
- [ ] 1.4 Add the dev app `packages/app` (`private: true`, NFS `createApp`,
      `@backstage/plugin-techdocs`) with an `app-config.yaml` holding the
      reader and generator settings from design, "Adopter requirements".
      Add the TechDocs backend only if the dev app needs it for the manual
      checks in group 5.
- [ ] 1.5 Run `yarn install`, `yarn fix --publish`, then `yarn dedupe`. Commit
      `yarn.lock`. Verify `yarn fix --check` and `yarn dedupe --check` exit 0.
- [ ] 1.6 Check that no package lists the other plugin as a dependency and that
      no import resolves into another `workspaces/*` directory.
- [ ] 1.7 Register the workspace where the repository lists workspaces:
      `.github/CODEOWNERS`, `Taskfile.yml`, and the root `README.md`. Check
      `.github/workflows/ci.yml` and `release_workspace.yml` to see whether
      the workspace is discovered automatically; edit them only if it is not.
- [ ] 1.8 Add a stub `.changeset/` directory entry (`config.json`, README as in
      the aws workspace) and a first changeset for both packages (`minor`,
      first release `0.1.0`).
- [ ] 1.9 Run `yarn tsc`, `yarn lint:all`, `CI=true yarn test:all`, then
      `yarn tsc && yarn build:api-reports:only` and `yarn build:knip-reports`.
      Commit the `report.api.md`, `report-legacy.api.md` and `knip-report.md`
      files. Verify `yarn build:api-reports:only --ci` exits 0.

## 2. D2 addon (ALYAOSS-79)

Covers _D2 rendering_ (all requirements), _Installation per addon_,
_New frontend system installation_, _Classic installation_ and
_D2 needs no reader settings_.

- [ ] 2.1 Write the generation script (kept in the package, for example
      `scripts/generate-d2-theme.mjs`) that builds the CSS for D2 theme 0 and
      theme 200 from the D2 theme catalog, scoped under `.d2 svg`. Commit the
      output as `src/d2Theme.ts`. Document how to regenerate it.
- [ ] 2.2 Implement `D2Addon` once and share it between both entry points: it
      appends one `<style>` to the shadow root (once), applies theme 0 or 200
      according to the active Backstage theme, shows `.d2-light` or `.d2-dark`
      to match the theme, and observes theme changes without reload. It
      returns `null`.
- [ ] 2.3 Size each diagram: `width: 100%; height: auto; max-width: 100%` on
      `.d2 > svg`, `.d2-light > svg` and `.d2-dark > svg`. No horizontal page
      overflow.
- [ ] 2.4 Leave pages without `.d2` and `.d2` elements with no SVG content
      unchanged (no frame, no style).
- [ ] 2.5 Wire the NFS module with `createFrontendModule({ pluginId:
'techdocs' })` and `AddonBlueprint` (extension name `d2`), and the
      `./legacy` export with `createTechDocsAddonExtension`. Check the exact
      extension id used for `disabled: true` and record it in the README.
- [ ] 2.6 Capture real fixtures with a documented script: build a small site
      with `mkdocs-d2-plugin` (fence, `![](x.d2)`, light and dark variant), and
      commit the HTML. Add the contract test that passes the fixtures through
      DOMPurify with the reader's exact options (`FORBID_TAGS: ['style']`) and
      asserts the SVG survives. `dompurify` is a dev dependency only.
- [ ] 2.7 Write one thorough test file with
      `@backstage/plugin-techdocs-addons-test-utils`, `screen` and `findBy*`:
      stylesheet added once, theme selection and theme switch, light and dark
      variants, page without D2 unchanged, empty `.d2` gets no frame. Add the
      NFS wiring test (one `addon` extension for `techdocs`).
- [ ] 2.8 Resolve design open question 2 (does the Backstage theme reach
      `data-md-color-scheme` in the shadow DOM) in the dev app, and record the
      answer in the README.
- [ ] 2.9 Write the README: purpose, install (NFS and legacy), disable,
      `mkdocs.yml` snippet, prerequisites (Python packages, `d2` >= 0.6.3),
      `dangerouslyAllowAdditionalPlugins: ['d2']` with the instance-wide
      warning, theme limit (only themes 0 and 200 exact), font note, CSP note,
      `<img src="x.svg">` workaround.
- [ ] 2.10 Add a changeset if group 1's changeset does not cover the final
      content. Run `yarn fix --publish`, `yarn dedupe`, `yarn tsc`,
      `yarn lint`, `CI=true yarn test`, then regenerate the API and knip
      reports. Verify each exits 0.

## 3. LikeC4 addon (ALYAOSS-80)

Covers _LikeC4 rendering_ (all requirements), _LikeC4 sanitizer settings_,
_LikeC4 script failure_, _Page stays usable_ and the installation requirements
for this addon.

- [ ] 3.1 Implement element discovery: `useShadowRootElements(['[view-id]'])`,
      keep tags ending in `-view`, accept a project name only when it matches
      `^[a-z][a-z0-9_-]*$`. No request when no element qualifies.
- [ ] 3.2 Build the script URL from the entity ref and
      `techdocsStorageApi.getStorageUrl()` (lower-cased
      `{storage}/{namespace}/{kind}/{name}/assets/mkdocs_likec4/likec4_views[_{project}].js`),
      never from page content.
- [ ] 3.3 Load the script with `<script src>` once per URL (module-level map of
      promises, entry deleted on failure so a later page can retry). No
      `fetch` + `blob:` loading (see design).
- [ ] 3.4 Size each element (`display: block; width: 100%`) and set the height
      from the view's aspect ratio once drawn (wide: `auto`; tall:
      `min(85vh, 1000px)`), with a bounded retry of about 10 s.
- [ ] 3.5 Failure handling: on `script.onerror` repeat the request once with
      `fetchApi` to read the status; replace each affected element's content
      with a message through `textContent` ("could not be loaded" for network
      or 404, "access was refused" for 401 and 403) and log the cause to the
      console. An error thrown in the addon must not break the page.
- [ ] 3.6 Wire the NFS module (extension name `likec4`) and the `./legacy`
      export, as in 2.5. Check the disable id.
- [ ] 3.7 Resolve design open questions 3 and 5 in the dev app: whether
      `color-scheme="auto"` follows the Backstage theme in the shadow DOM, and
      whether a missing-sanitizer-keys warning can be detected. Record both in
      the README (documentation only is acceptable for the second).
- [ ] 3.8 Capture fixtures with `likec4-view` HTML from a real `mkdocs-likec4`
      build. The model used for the build is the example from 4.1: if 4.1 is
      not merged yet, use a minimal local model and replace it once 4.1 lands.
      Add the contract test with DOMPurify and the reader's sanitizer options,
      covering both cases: without the two regexps the element is removed, with
      them it is kept with its attributes.
- [ ] 3.9 Write one thorough test file: one script request for several
      elements, none for none, tag and project validation, 404 and 401/403
      messages, retry after failure, no second definition after navigation.
      Add the NFS wiring test.
- [ ] 3.10 Write the README: install (NFS and legacy), disable, `mkdocs.yml`
      snippet, prerequisites (`mkdocs-likec4`, Node >= 22.12, `likec4` CLI,
      `graphviz` only with `use_dot: true`, `likec4.config.json` or `project=`),
      the two `techdocs.sanitizer` keys with example values and the statement
      that views are removed without them, the generator allow-list entry
      `likec4`, the trust note on the loaded script, and the exclusion of the
      full viewer.
- [ ] 3.11 Run `yarn fix --publish`, `yarn dedupe`, `yarn tsc`, `yarn lint`,
      `CI=true yarn test`, then regenerate the API and knip reports. Verify each
      exits 0.

## 4. Example model, fixtures and documentation (ALYAOSS-81)

Covers _Architecture documentation_ and provides the fixtures used by groups 2,
3 and 5.

- [ ] 4.1 Create `workspaces/architecture-as-code/examples/` with a small
      TechDocs site (`mkdocs.yml` with `techdocs-core`, `d2`, `likec4`;
      `docs/index.md`; one page with a D2 fence and a `.d2` image; one page with
      `likec4-view` fences) and a `likec4.config.json`, a model and at least two
      views. Add a `catalog-info.yaml` with the `backstage.io/techdocs-ref`
      annotation for the dev app.
- [ ] 4.2 Verify the model with the `likec4` CLI (validate/build) and document
      the command. Verify the D2 sources with `d2`.
- [ ] 4.3 Create `workspaces/architecture-as-code/docs/` with `index.md`, one
      page per plugin (`techdocs-module-addon-d2.md`,
      `techdocs-module-addon-likec4.md`) and `mkdocs.yml`, following
      `workspaces/aws/docs`.
- [ ] 4.4 Create the workspace's own LikeC4 model in
      `docs/architecture/c4/` (`likec4.config.json`, `spec.c4`, `model.c4`,
      `views.c4`) covering the build side (MkDocs, `d2`, `likec4`), the
      TechDocs reader (sanitizer, addons) and the two addons, as
      `workspaces/aws/docs/architecture/c4` does.
- [ ] 4.5 Document the generator image requirements and a minimal CI recipe
      (`techdocs-cli generate` with `--defaultPlugin`/allow-list) in the docs, as
      guidance only; no image is built here.
- [ ] 4.6 Write the workspace `README.md` (packages, how to run the dev app,
      links to the plugin READMEs and the docs).
- [ ] 4.7 Run `yarn prettier --check` on the new Markdown and config files, and
      check that every relative link resolves.

## 5. Verify (ALYAOSS-82)

Covers every scenario of the five specs.

- [ ] 5.1 `openspec validate add-architecture-as-code-techdocs --strict` exits 0.
- [ ] 5.2 From `workspaces/architecture-as-code`: `yarn tsc`, `yarn lint:all`,
      `CI=true yarn test:all`, `yarn fix --check`, `yarn dedupe --check`,
      `yarn build:api-reports:only --ci` all exit 0, and `git status` shows a
      clean tree afterwards.
- [ ] 5.3 Compare the two `backstage.json` versions and search for
      cross-workspace imports (workspace spec scenarios).
- [ ] 5.4 In the dev app, open the D2 page in light and dark themes, switch the
      theme, and confirm colours, sizing and no horizontal overflow.
- [ ] 5.5 In the dev app, open the LikeC4 page with and without the two
      sanitizer keys, with a missing script (404) and with a refused request
      (401/403), and confirm the messages and that the page stays usable.
- [ ] 5.6 Install each addon alone and confirm the other language is left as
      built (_Installation per addon_). Disable each addon through
      `app.extensions` and confirm the reader behaves as without it.
- [ ] 5.7 Report each scenario as covered by a test, covered by a manual check,
      or not covered, and list deviations in a comment on ALYAOSS-82.

## 6. Archive (ALYAOSS-83)

- [ ] 6.1 After merge and release, run
      `openspec archive add-architecture-as-code-techdocs` and open the archive
      PR. Verify the specs are merged into `openspec/specs/architecture-as-code/`.
