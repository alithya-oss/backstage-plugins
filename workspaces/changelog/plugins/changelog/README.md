# @alithya-oss/backstage-plugin-changelog

Backstage Changelog Plugin is configurable and customizable plugin for viewing a changelog.
You can write your own parser or use default one, which follows [Keep the changelog](https://keepachangelog.com/) notation.

### What is Changelog, why and who needs it?

Description from [Keep the changelog](https://keepachangelog.com/).

A changelog is a file which contains a curated, chronologically ordered list of notable changes for each version of a project.
It is being created to make it easier for users and contributors to see precisely what notable changes have been made between each release (or version) of the project.
People need changelog. Whether consumers or developers, the end users of software are human beings who care about what's in the software. When the software changes, people want to know why and how.

# Getting started

If you haven't already, check out the [Backstage docs](https://backstage.io/docs/getting-started/) and create a Backstage application with

```
npx @backstage/create-app
```

Then, you will need to install and configure the changelog plugins for the frontend and the backend.
Backend plugin installation can be found here: [Backend plugin](https://github.com/RSC-Labs/backstage-changelog-plugin/tree/main/plugins/backstage-changelog-plugin-backend)

## Frontend plugin

Install:

```bash
cd packages/app
yarn add @alithya-oss/backstage-plugin-changelog
```

Requirements:

- React 18 (`react@^18` peer dependency).
- The Backstage UI styles must be loaded by your app (`@backstage/ui/css/styles.css`). Apps on a recent Backstage release already do this.

The plugin shows a changelog for entities that have the `changelog-file-ref` annotation, or the `changelog-name` annotation together with `backstage.io/source-location`. Entities without them show nothing.

### New frontend system

The package default export is the frontend plugin. Add it to your app features:

```ts
// packages/app/src/App.tsx
import { createApp } from '@backstage/frontend-defaults';
import changelogPlugin from '@alithya-oss/backstage-plugin-changelog';

export default createApp({
  features: [changelogPlugin],
});
```

If your app uses feature discovery, installing the package is enough. The plugin provides:

- the changelog API,
- an entity card for the overview page,
- a `Changelog` entity tab.

Both the card and the tab are filtered to entities with a changelog annotation. You can enable, disable or reorder them in `app-config.yaml` like any other extension, for example:

```yaml
app:
  extensions:
    - entity-card:changelog: false
```

> **Limitation:** the custom `parser` option is not available in the new frontend system. The plugin always uses the default Keep a Changelog parser. If you need a custom parser, use the old frontend system exports below.

### Old frontend system

The old frontend system exports are still available from the same entry point, so existing apps need no changes.

#### Card in Overview page

Add the card to `packages/app/src/components/catalog/EntityPage.tsx`:

```jsx
// import:
import { EntityChangelogCard } from '@alithya-oss/backstage-plugin-changelog';

// use it in entity view
const overviewContent = (
  <Grid container
  ...
    <Grid item md={6} xs={12}>
      <EntityChangelogCard />
    </Grid>
  </Grid>
)
```

<img src='https://raw.githubusercontent.com/RSC-Labs/backstage-changelog-plugin/main/docs/changelog_entity_card.png' alt='Changelog card screenshot'>

#### Table in separated tab

Add content to `packages/app/src/components/catalog/EntityPage.tsx`:

```jsx
// import:
import { EntityChangelogContent } from '@alithya-oss/backstage-plugin-changelog';

const serviceEntityPage = (
  <EntityLayout
  ...
    <EntityLayout.Route path="/changelog" title="Changelog">
      <EntityChangelogContent/>
    </EntityLayout.Route>
  </Grid>
)
```

<img src='https://raw.githubusercontent.com/RSC-Labs/backstage-changelog-plugin/main/docs/changelog_entity_content.png' alt='Changelog content screenshot'>

### Frontend configuration (old frontend system only)

We have created parser, which shall be able to parse English version of [Keep the changelog](https://keepachangelog.com/).
If you have different notation in your organization, you can define your own parser and pass it to the plugin.

#### How to create my own parser?

Info: If you have your own parser already created, it shall be inserted in following way:

```jsx
import { myParser } from './yourParser';
...
<Grid item md={6} xs={12}>
    <EntityChangelogCard parser={myParser} />
</Grid>
```

Parser is represented by following type:

```jsx
/**
 * Props for {@link EntityChangelogCard}.
 * Props for {@link EntityChangelogContent}
 * @public
 */
export interface EntityChangelogProps {
    parser?(content: string) : ChangelogProps[]
}

```

It shall take `string` as argument and shall produce array of `ChangelogProps` output which follows:

```jsx
export type ChangelogAction = {
  name: string,
  counter: number,
  content: string,
  icon?: any,
};

export type ChangelogProps = {
  versionNumber: string,
  actions: ChangelogAction[],
  versionContent: string | undefined,
};
```

Every field matches corresponding information in ChangelogCard or ChangelogContent.

Let's assume that your content follows "Keep the changelog" format, so your CHANGELOG looks like this:

```md
# Changelog

## [1.1.1] - 2023-03-05

### Added

- Polish translation

### Removed

- Foreign translation
```

Properly mapping to ChangelogProps format is:

```
versionNumber = "[1.1.1] - 2023-03-05"
actions = [
  {
    name: "Added",
    counter: 1 // because there is only one change - Polish translation added
    content: "- Polish translation",
    icon: <some react component, for example from @remixicon/react>
  },
  {
    name: "Removed",
    counter: 1 // because there is only one change - Foreign translation removed
    content: "- Foreign translation",
    icon: <some react component, for example from @remixicon/react>
  }
]
versionContent = "
### Added

- Polish translation

### Removed

- Foreign translation
"
```

Please remember that you need to return array of ChangelogProps because single ChangelogProps is related to one version (e.g. [1.1.1] - 2023-03-05) and its content.

## TODO

[ ] Unit tests

[ ] Move logic from frontend to backend

## Contribution

Contributions are welcome and they are greatly appreciated!

## License

Licensed under the Mozilla Public License, Version 2.0: https://www.mozilla.org/en-US/MPL/2.0/

---

© 2023 RSC https://rsoftcon.com/
