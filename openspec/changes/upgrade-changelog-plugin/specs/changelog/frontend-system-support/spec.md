## Purpose

Defines how apps consume the plugin: through the new frontend system from the
`./alpha` entry point, and through the classic system from the root entry point,
which keeps its current public names.

## ADDED Requirements

### Requirement: NFS installation

The package SHALL expose, from its `./alpha` entry point, a default export created
with `createFrontendPlugin` with plugin id `changelog`. It SHALL provide an API
extension for `changelogApiRef`, an entity card extension and an entity content
extension, so an NFS app installs the plugin by adding that export to its
features, with no adapter code.

#### Scenario: Installed in an NFS app

- **WHEN** an NFS app lists the `./alpha` default export as a feature
- **THEN** the changelog API, entity card and entity content extensions are
  present in the app's extension tree

#### Scenario: API resolves

- **WHEN** a component in the NFS app requests `changelogApiRef`
- **THEN** it receives a `ChangelogClient` built from the app's discovery and
  fetch APIs

### Requirement: Entity filtering

The entity card and entity content extensions SHALL be enabled only for entities
carrying the changelog annotation.

#### Scenario: Annotated entity

- **WHEN** an entity has the changelog annotation
- **THEN** both extensions render for it

### Requirement: Classic compatibility

The root entry point SHALL continue to export `EntityChangelogCard`,
`EntityChangelogContent`, `semverParser`, `isChangelogAvailable`,
`getInfoAboutChangelogAnnotationConfiguration`, `CHANGELOG_ANNOTATION_REF`,
`CHANGELOG_ANNOTATION_NAME`, and the types `EntityChangelogProps`,
`ChangelogAction` and `ChangelogProps`, with unchanged names and compatible types.

#### Scenario: A classic entity page keeps working

- **WHEN** a classic app mounts `EntityChangelogContent` on an entity route
  without code changes
- **THEN** it renders the changelog

#### Scenario: Public API report

- **WHEN** `report.api.md` is regenerated
- **THEN** no export listed above is removed or renamed

### Requirement: Backend unchanged

The backend package SHALL keep its plugin id, routes and annotation handling. Its
release SHALL carry only the framework bump.

#### Scenario: Backend routes

- **WHEN** the backend router tests run after the bump
- **THEN** they pass without modification to their assertions
