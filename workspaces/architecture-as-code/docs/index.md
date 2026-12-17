# Architecture-as-code plugins

Documentation for the `@alithya-oss` TechDocs addons maintained in the
`workspaces/architecture-as-code` workspace of the
[alithya-oss/backstage-plugins](https://github.com/alithya-oss/backstage-plugins)
repository. The addons display diagrams that MkDocs builds from code.

## Plugins

- [D2 addon](techdocs-module-addon-d2.md): restores the colours of the diagrams
  built by `mkdocs-d2-plugin`.
- [LikeC4 addon](techdocs-module-addon-likec4.md): loads and sizes the views
  built by `mkdocs-likec4`.

The two addons are independent. Install one, the other, or both.

## Generator requirements and CI recipe

The diagrams are rendered when the site is built, not in the browser. The image
or runner that runs `techdocs-cli generate` needs:

- Python packages `mkdocs-techdocs-core`, `mkdocs-d2-plugin` and `mkdocs-likec4`.
- The `d2` binary (0.6.3 or later) for D2.
- Node.js 22.12 or later and the `likec4` CLI for LikeC4 (plus `graphviz` only
  when `use_dot: true`).

A minimal recipe (guidance only, no image is built by this repository):

```bash
techdocs-cli generate --no-docker --source-dir . --output-dir ./site
techdocs-cli publish --publisher-type awsS3 --storage-name "$BUCKET" \
  --entity default/component/my-service
```

Each plugin must also be allowed in the generator configuration, for example
`techdocs.generator.mkdocs.dangerouslyAllowAdditionalPlugins: ['d2', 'likec4']`.
This setting applies to the whole instance. See each plugin page for the
reader-side settings.

A working example site is in `examples/` of the workspace.

## Architecture

The LikeC4 model of the workspace is in `architecture/c4/`.
