---
'@alithya-oss/backstage-plugin-changelog': minor
---

Added New Frontend System support. The package's default export is now the frontend plugin, providing the changelog API, an entity card and a `Changelog` entity tab, shown only for entities with a changelog annotation. The old frontend system exports (`EntityChangelogCard`, `EntityChangelogContent` and the helpers) are still exported by name from the same entry point, so apps on the old frontend system need no changes.
