# architecture-as-code/configuration Specification

## Purpose

Defines how adopters install each addon and what they must provide in their
MkDocs build.

## Requirements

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

### Requirement: Generator allow-list

Each addon README SHALL state that its MkDocs plugin (`d2`, `likec4`) must be
added to `techdocs.generator.mkdocs.dangerouslyAllowAdditionalPlugins` (or the
equivalent CLI option), and that this applies to the whole instance.

#### Scenario: README allow-list

- **WHEN** an addon README is read
- **THEN** it names the plugin entry for the allow-list and states the instance-wide effect

### Requirement: LikeC4 sanitizer settings

The LikeC4 addon SHALL require `techdocs.sanitizer.allowedCustomElementTagNameRegExp`
and `techdocs.sanitizer.allowedCustomElementAttributeNameRegExp` to match the
`likec4-view` elements and their attributes, because the reader removes other custom
elements before any addon runs. Its README SHALL list both keys with example values.

#### Scenario: LikeC4 configured

- **WHEN** the LikeC4 addon is installed with both keys matching the view elements
- **THEN** it renders its views

#### Scenario: Keys documented

- **WHEN** the LikeC4 README is read
- **THEN** it states that views are removed by the reader without these keys and gives example values

### Requirement: D2 needs no reader settings

The D2 addon SHALL work with no `techdocs.sanitizer` settings, and neither addon
SHALL require backend changes.

#### Scenario: D2 default reader configuration

- **WHEN** the D2 addon is installed and `d2` is in the generator allow-list
- **THEN** it renders its diagrams
