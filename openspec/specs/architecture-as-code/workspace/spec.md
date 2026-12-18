# architecture-as-code/workspace Specification

## Purpose

Defines the `architecture-as-code` workspace: its place in the repository, its
framework pin, its packages and the checks every change to it must pass.

## Requirements

### Requirement: Independent workspace

The repository SHALL contain `workspaces/architecture-as-code` as an independent
Backstage workspace with its own `package.json`, `yarn.lock`, `backstage.json`,
`tsconfig.json` and `.changeset/` directory. It SHALL NOT import code from other
workspaces.

#### Scenario: Workspace installs on its own

- **WHEN** `yarn install` is run from `workspaces/architecture-as-code`
- **THEN** it succeeds without any file outside that directory being modified

#### Scenario: No cross-workspace import

- **WHEN** the workspace sources are searched for imports that resolve into another
  `workspaces/*` directory
- **THEN** none are found

### Requirement: Framework pin

`workspaces/architecture-as-code/backstage.json` SHALL pin the same Backstage
release as `workspaces/aws`.

#### Scenario: Versions match

- **WHEN** the `version` field of both `backstage.json` files is compared
- **THEN** the values are equal

### Requirement: Package set

The workspace SHALL contain exactly two published plugin packages,
`@alithya-oss/backstage-plugin-techdocs-module-addon-d2` in
`plugins/techdocs-module-addon-d2/` and
`@alithya-oss/backstage-plugin-techdocs-module-addon-likec4` in
`plugins/techdocs-module-addon-likec4/`, both licensed Apache-2.0. The two
packages SHALL NOT depend on each other.

#### Scenario: Package names and directories

- **WHEN** the `name` field of each plugin `package.json` is read
- **THEN** it equals the scope prefix followed by the directory name

#### Scenario: Independent installation

- **WHEN** the dependencies of each plugin package are listed
- **THEN** neither lists the other plugin

### Requirement: Entry points

Each package SHALL export the new frontend system plugin as the named export of its
root entry point, and the classic TechDocs addon from the `./legacy` entry point.
Exports SHALL be named exports only.

#### Scenario: NFS at the root

- **WHEN** an NFS app imports the root entry point of a package
- **THEN** it receives a frontend module for the `techdocs` plugin that adds the addon

#### Scenario: Classic addon from legacy

- **WHEN** a classic app imports `D2Addon` or `LikeC4Addon` from `./legacy`
- **THEN** it can register it as a child of the TechDocs reader page

### Requirement: Verification gates

A change to the workspace SHALL pass `yarn tsc`, `yarn lint`, `CI=true yarn test`,
`yarn fix --check` and `yarn dedupe --check`, and SHALL keep each package's
`report.api.md` and `knip-report.md` generated and up to date.

#### Scenario: Clean checks

- **WHEN** the gates are run on a branch with no pending edits
- **THEN** all exit with status 0 and leave the working tree unchanged

### Requirement: Architecture documentation

The workspace SHALL contain `docs/` with an index and one page per plugin, and the
LikeC4 model and views of the workspace under `docs/architecture/c4/`.

#### Scenario: Docs present

- **WHEN** the `docs/` directory is listed
- **THEN** it contains an index page, a page for each plugin, and
  `architecture/c4/` with LikeC4 sources
