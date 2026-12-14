# Example TechDocs site

A small TechDocs site used as the fixture for `techdocs-module-addon-d2` and
`techdocs-module-addon-likec4`. It is also the source for the real HTML
fixtures captured for the addon contract tests and for the manual checks in
the dev app.

## Layout

| Path                 | Purpose                                                           |
| -------------------- | ----------------------------------------------------------------- |
| `mkdocs.yml`         | MkDocs config with `techdocs-core`, `d2` and `likec4`             |
| `catalog-info.yaml`  | Catalog entity with the `backstage.io/techdocs-ref` annotation    |
| `docs/`              | Pages: `index.md`, `d2.md` (D2 fence and `.d2` file), `likec4.md` |
| `likec4.config.json` | LikeC4 project config (project name `techdocs-example`)           |
| `model/`             | LikeC4 model: `spec.c4`, `model.c4`, `views.c4`                   |

The `likec4.config.json` sits above `docs/`, so `mkdocs-likec4` finds the
project without a `project=` option on the fence.

## LikeC4 views

| View id  | Scope           | Shows                                       |
| -------- | --------------- | ------------------------------------------- |
| `index`  | whole model     | People, the portal, CI and object storage   |
| `portal` | `portal`        | TechDocs reader and backend, and neighbours |
| `reader` | `portal.reader` | The LikeC4 addon and the sanitizer          |

## Validate the model

Needs Node 22.12 or later. Run from this directory:

```bash
npx likec4@1.53.0 validate --json .
```

The command exits 0 and prints `"valid": true` when the model is correct. To
also check that every view lays out, build it:

```bash
npx likec4@1.53.0 build -o /tmp/likec4-example-site .
```

## Validate the D2 sources

```bash
d2 fmt --check docs/build-flow.d2
```

## Build the site

Needs `mkdocs-techdocs-core`, `mkdocs-d2-plugin`, `mkdocs-likec4`, the `d2`
binary and the `likec4` CLI (see the plugin READMEs):

```bash
npx techdocs-cli generate --no-docker --source-dir . --output-dir site
```

Both `d2` and `likec4` must be allowed as additional plugins for the build.
