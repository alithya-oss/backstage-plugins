# @alithya-oss/backstage-plugin-changelog

## 2.0.0

### Major Changes

- 55c6467: Updated to Backstage 1.57.4.

  **BREAKING** (`@alithya-oss/backstage-plugin-changelog`): the `react` peer dependency is now `^18`. Apps still on React 16 or 17 must upgrade React before updating this package.

### Minor Changes

- 3aa92cf: Migrated the entity card and content from Material UI to Backstage UI, and replaced the `@material-ui/*` dependencies with `@backstage/ui` and `@remixicon/react`. The app must load the Backstage UI styles (`@backstage/ui/css/styles.css`), which apps on a recent Backstage release already do.
- a712209: Added New Frontend System support. The package's default export is now the frontend plugin, providing the changelog API, an entity card and a `Changelog` entity tab, shown only for entities with a changelog annotation. The old frontend system exports (`EntityChangelogCard`, `EntityChangelogContent` and the helpers) are still exported by name from the same entry point, so apps on the old frontend system need no changes.

## 1.0.4

### Patch Changes

- f3e3867: bump framework version 1.49.3

## 1.0.3

### Patch Changes

- 2f8d114: Bump Backstage framework dependencies v1.39.0

## 1.0.2

### Patch Changes

- f021c9d: Bump Backstage framework version 1.38.1

## 1.0.1

### Patch Changes

- 1cc277e: Bump Backstage framework version 1.35.1

## 1.0.0

### Major Changes

- 6bb12f9: Refreshed the unmaintained 'rcs-labs/backstage-changelog-plugin' to ensure compatibility with the Backstage framework version 1.35.x and later.
