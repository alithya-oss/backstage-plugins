# architecture-as-code

Backstage plugins that render architecture-as-code diagrams in TechDocs.

| Package                                                               | Purpose                                                         |
| --------------------------------------------------------------------- | --------------------------------------------------------------- |
| `@alithya-oss/backstage-plugin-techdocs-module-addon-d2`              | Renders `mkdocs-d2-plugin` D2 diagrams                          |
| `@alithya-oss/backstage-plugin-techdocs-module-addon-likec4`          | Renders `mkdocs-likec4` LikeC4 views and the full LikeC4 viewer |
| `@alithya-oss/backstage-plugin-techdocs-backend-module-likec4-viewer` | Builds the full LikeC4 viewer in each docs site                 |

## Dev app

`yarn start` runs the dev app (`packages/app`, port 3000) and a backend with the
catalog, auth (guest) and TechDocs plugins (`packages/backend`, port 7007). The
backend builds docs locally, so the machine needs `mkdocs`, `mkdocs-techdocs-core`,
`mkdocs-d2-plugin` and `d2` on the `PATH`.

To see a D2 page, register a component whose `backstage.io/techdocs-ref` points to
a MkDocs site that uses the `d2` plugin, for example through
`catalog.locations` in a local `app-config.local.yaml`.
