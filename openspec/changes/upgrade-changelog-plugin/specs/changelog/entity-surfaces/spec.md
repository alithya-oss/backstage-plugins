## Purpose

Defines what the plugin shows on a catalog entity page: a summary card and a full
content tab for the entity's changelog, how they depend on the changelog
annotation, and that they are built on Backstage UI.

## ADDED Requirements

### Requirement: Entity card

The plugin SHALL provide an entity card listing the latest versions parsed from
the entity's changelog. Selecting a version SHALL open a dialog showing that
version's content rendered as Markdown.

#### Scenario: Versions are listed

- **WHEN** the card renders for an entity whose changelog parses into several
  versions
- **THEN** the versions appear newest first with their action counters

#### Scenario: A version is opened

- **WHEN** a user selects a version in the card
- **THEN** a dialog shows that version's Markdown content and can be dismissed

### Requirement: Entity content

The plugin SHALL provide an entity content view rendering the complete parsed
changelog in a table, with each version's content rendered as Markdown.

#### Scenario: Full changelog

- **WHEN** the content view renders for an entity with a changelog
- **THEN** every parsed version is present in the table

### Requirement: Missing annotation

When the entity lacks the changelog annotation, the classic components SHALL render
an empty state explaining how to configure it. Under the new frontend system the
card and content SHALL be absent for such an entity instead.

#### Scenario: Classic empty state

- **WHEN** the classic card renders for an entity without the annotation
- **THEN** the empty state with the annotation guidance is shown

#### Scenario: NFS absence

- **WHEN** an NFS entity page renders for an entity without the annotation
- **THEN** neither the changelog card nor the changelog tab is present

### Requirement: Custom parser

The classic components SHALL continue to accept the optional `parser` prop, and a
custom parser's output SHALL render the same way as the default one.

#### Scenario: Parser override

- **WHEN** a component renders with a `parser` returning one version
- **THEN** exactly that version is shown

### Requirement: Built on Backstage UI

The plugin's own components SHALL use `@backstage/ui` components and CSS modules
with BUI design tokens, and icons from `@remixicon/react`. The plugin SHALL NOT
declare `@material-ui/*` or `@mui/*` dependencies. A component with no BUI
equivalent, such as Markdown rendering, MAY use `@backstage/core-components`, and
each such use SHALL be recorded in the design.

#### Scenario: No MUI declared

- **WHEN** the frontend `package.json` is read
- **THEN** it lists no `@material-ui/*` or `@mui/*` dependency

#### Scenario: No MUI imported

- **WHEN** `plugins/changelog/src` is searched for `@material-ui` or `@mui`
- **THEN** there are no matches
