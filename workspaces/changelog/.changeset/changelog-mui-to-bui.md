---
'@alithya-oss/backstage-plugin-changelog': minor
---

Migrated the entity card and content from Material UI to Backstage UI, and replaced the `@material-ui/*` dependencies with `@backstage/ui` and `@remixicon/react`. The app must load the Backstage UI styles (`@backstage/ui/css/styles.css`), which apps on a recent Backstage release already do.
