# Example TechDocs site

A small TechDocs site used as the fixture for `techdocs-module-addon-d2` and
`techdocs-module-addon-likec4`. It is also the source for the real HTML
fixtures captured for the addon contract tests and for the manual checks in
the dev app.

## Layout

| Path                    | Purpose                                                                   |
| ----------------------- | ------------------------------------------------------------------------- |
| `mkdocs.yml`            | MkDocs config with `techdocs-core`, `d2` and `likec4`                     |
| `catalog-info.yaml`     | Catalog entity with the `backstage.io/techdocs-ref` annotation            |
| `docs/index.md`         | Home page                                                                 |
| `docs/architecture/d2/` | D2 page (`index.md`, a fence and two images), `portal.d2` and `reader.d2` |
| `docs/architecture/c4/` | LikeC4 page (`index.md`), `likec4.config.json` and `*.c4` model           |

The `likec4.config.json` sits next to the LikeC4 page, so `mkdocs-likec4`
finds the project (`techdocs-example`) without a `project=` option on the
fence.

## LikeC4 views

| View id       | Scope           | Shows                                               |
| ------------- | --------------- | --------------------------------------------------- |
| `index`       | whole model     | People, the portal, CI and object storage           |
| `portal`      | `portal`        | TechDocs reader and backend, and neighbours         |
| `reader`      | `portal.reader` | The LikeC4 addon and the sanitizer                  |
| `global-view` | whole model     | Every element at every level, and all relationships |

## Validate the model

Needs Node 22.12 or later. Run from this directory:

```bash
npx likec4@1.53.0 validate --json docs/architecture/c4
```

The command exits 0 and prints `"valid": true` when the model is correct. To
also check that every view lays out, build it:

```bash
npx likec4@1.53.0 build -o /tmp/likec4-example-site docs/architecture/c4
```

## Full viewer

The LikeC4 page embeds the full LikeC4 viewer. The dev app backend runs the
`techdocs-backend-module-likec4-viewer` module: after each docs build it runs
`likec4 build` for the project in `docs/architecture/c4` and publishes the
viewer in `architecture/c4/viewer/` of the built site. Nothing is committed and
the example needs no MkDocs hook.

## Validate the D2 sources

```bash
d2 fmt --check docs/architecture/d2/portal.d2 docs/architecture/d2/reader.d2
```

## Build the site

Needs `mkdocs-techdocs-core`, `mkdocs-d2-plugin`, `mkdocs-likec4`, the `d2`
binary and the `likec4` CLI (see the plugin READMEs):

```bash
npx techdocs-cli generate --no-docker --source-dir . --output-dir site
```

Both `d2` and `likec4` must be allowed as additional plugins for the build.
