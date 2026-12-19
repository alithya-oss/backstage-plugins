# @alithya-oss/backstage-plugin-techdocs-backend-module-likec4-viewer

A TechDocs backend module that publishes the full [LikeC4](https://likec4.dev)
viewer (`likec4 build`) in each docs site that has a LikeC4 project. The viewer
lists every view, navigates between them, and has search, element details, zoom
and pan.

The build runs in the backend, as platform code. Docs repositories only provide
the model: they need no MkDocs hook and no script, and the TechDocs key
allow-list stays as it is.

Show the viewer on a page with the
[`techdocs-module-addon-likec4`](../techdocs-module-addon-likec4/README.md)
frontend addon and a placeholder (see [Use](#use)).

## Install

```sh
yarn --cwd packages/backend add @alithya-oss/backstage-plugin-techdocs-backend-module-likec4-viewer
```

```ts
// packages/backend/src/index.ts
backend.add(import('@backstage/plugin-techdocs-backend'));
backend.add(
  import('@alithya-oss/backstage-plugin-techdocs-backend-module-likec4-viewer'),
);
```

## Configuration

```yaml
techdocs:
  builder: 'local'
  generator:
    runIn: 'local'
  likec4Viewer:
    # Executable and first arguments of the LikeC4 CLI, run without a shell.
    # Default: ['likec4'].
    command: ['likec4']
    # Folder of the viewer inside the project folder of the site. Default: viewer.
    outputDirName: viewer
    # Time limit of one build, in milliseconds. Default: 300000.
    timeoutMs: 300000
```

- The module needs `techdocs.generator.runIn: local`. With another value it logs
  an error and does nothing.
- The backend host needs Node.js and the LikeC4 CLI 1.61 or later. Install it
  at a pinned version in the backend image rather than using `npx`, which
  downloads it at build time.
- The module replaces the default TechDocs generator with one that runs it,
  then the viewer builds. Do not combine it with another module that also
  replaces the default generator.
- With `techdocs.builder: external`, the backend does not build docs, so the
  module has no effect. Run `likec4 build` in your CI instead, with the same
  options as below.

## Use

After the MkDocs build, the module looks for LikeC4 projects in the docs folder
(`docs_dir` of `mkdocs.yml`): each folder with a `likec4.config.json` or a
`.likec4rc`. For a project in `<docs>/architecture/c4` it runs:

```sh
likec4 build --base ./ --use-hash-history --no-build-webcomponent --no-use-dot \
  -o <site>/architecture/c4/viewer <docs>/architecture/c4
```

Put the placeholder on any page. The path is relative to the root of the site:

```html
<div
  data-likec4-viewer="architecture/c4/viewer/index.html"
  data-likec4-title="LikeC4 viewer"
></div>
```

- Projects defined by `likec4.config.{js,ts,mjs,cjs,mts,cts}` are skipped with a
  warning, because the CLI would run that file as code. Use
  `likec4.config.json`.
- Hidden folders and `node_modules` are not searched.
- A failed viewer build is logged in the build log and does not fail the docs
  build. The page then shows the addon's "could not be loaded" message.

## Security

The module runs the LikeC4 CLI on the model files of the docs repository, as
`mkdocs-likec4` does for the views. The model is data. The published viewer is
JavaScript from the docs site that the addon runs in the reader with the page's
origin; enable it only for TechDocs sources you trust.
