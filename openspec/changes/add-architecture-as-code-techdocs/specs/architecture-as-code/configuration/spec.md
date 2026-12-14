## Purpose

Defines how adopters install each addon and what they must provide in their
MkDocs build.

## ADDED Requirements

### Requirement: Installation per addon

An adopter SHALL be able to install the D2 addon, the LikeC4 addon, or both, and
each SHALL work without the other.

#### Scenario: D2 only

- **WHEN** only the D2 addon is installed
- **THEN** D2 diagrams render and LikeC4 views are left as built

#### Scenario: LikeC4 only

- **WHEN** only the LikeC4 addon is installed
- **THEN** LikeC4 views render and D2 diagrams are left as built

### Requirement: New frontend system installation

In an NFS app, installing an addon SHALL require adding its root export to the app
features, and SHALL NOT require code changes in the app. Each addon SHALL be
disableable through the standard extension `disabled` setting in `app-config`.

#### Scenario: Add feature

- **WHEN** the root export is added to the app features
- **THEN** the addon is active on the TechDocs reader page

#### Scenario: Disable

- **WHEN** the addon extension is set to `disabled: true` in `app-config`
- **THEN** the reader page behaves as without the addon

### Requirement: Classic installation

In a classic app, the addon SHALL be installed by registering the `./legacy` export
as a child of the TechDocs reader page.

#### Scenario: Register legacy addon

- **WHEN** `D2Addon` or `LikeC4Addon` is added under the reader page addons
- **THEN** it is active on that page

### Requirement: Documented generator prerequisites

Each addon README SHALL list the build-time prerequisites of its MkDocs plugin
(Python package, binaries, Node and the `likec4` CLI where relevant) and give a
working `mkdocs.yml` snippet. The addons SHALL NOT install or run these tools.

#### Scenario: README content

- **WHEN** an addon README is read
- **THEN** it names the MkDocs plugin, its prerequisites and a `mkdocs.yml` snippet

### Requirement: No new configuration required

The addons SHALL work with no new `app-config` keys and no backend changes.

#### Scenario: Default configuration

- **WHEN** an addon is installed with an unchanged `app-config`
- **THEN** it renders its diagrams
