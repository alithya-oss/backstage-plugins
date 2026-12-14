## Purpose

Defines how LikeC4 views produced at build time by `mkdocs-likec4` appear in the
TechDocs reader once the LikeC4 addon is installed.

## ADDED Requirements

### Requirement: Web component script is loaded

The LikeC4 addon SHALL load the web component script that `mkdocs-likec4`
generates for the current TechDocs site, so that the `likec4-view` elements in
the page are upgraded and display their view. The request SHALL be authenticated
as other TechDocs static requests are, and the script SHALL be loaded at most once
per page.

#### Scenario: View appears

- **WHEN** a page containing a `likec4-view` element is opened in the reader
- **THEN** the script is requested from the site of the current entity and the view is displayed

#### Scenario: Single load

- **WHEN** a page contains several `likec4-view` elements
- **THEN** the script is requested once

#### Scenario: Navigation

- **WHEN** the user navigates between two pages of the same site
- **THEN** the views of the new page are displayed and the script is not defined twice

### Requirement: Views are sized

The addon SHALL give each view a width within the content column and a non-zero
height.

#### Scenario: Default size

- **WHEN** a view is displayed without explicit size
- **THEN** it fills the column width and has a visible height

### Requirement: Full viewer in a sandboxed frame

When the user opens a view in full viewer mode, the addon SHALL mount the viewer in
a frame whose `sandbox` attribute grants only the permissions the viewer needs and
never `allow-same-origin` together with `allow-scripts` for content of another origin.

#### Scenario: Open full viewer

- **WHEN** the user requests the full viewer of a view
- **THEN** it opens in a sandboxed frame and the reader page keeps its own state

### Requirement: Pages without LikeC4

The addon SHALL NOT request the script on pages with no `likec4-view` element.

#### Scenario: Page without views

- **WHEN** a page contains no `likec4-view` element
- **THEN** no script request is made
