## Purpose

Defines how D2 diagrams produced at build time by `mkdocs-d2-plugin` appear in the
TechDocs reader once the D2 addon is installed.

## ADDED Requirements

### Requirement: Inline SVG is displayed

The D2 addon SHALL keep each SVG produced by `mkdocs-d2-plugin` visible in the
reader content, whether it came from a `d2` code fence or from a `.d2` image
reference.

#### Scenario: Fenced diagram

- **WHEN** a page built with `mkdocs-d2-plugin` contains a `d2` fence and is opened
  in the reader
- **THEN** the rendered diagram is visible in place of the fence

#### Scenario: Image reference

- **WHEN** a page contains `![](diagram.d2)` and is opened in the reader
- **THEN** the rendered diagram is visible at that position

### Requirement: Diagram fits the page

The addon SHALL size each diagram to the width of the content column without
horizontal page overflow, preserving its aspect ratio.

#### Scenario: Wide diagram

- **WHEN** a diagram is wider than the content column
- **THEN** it is scaled down to the column width and the page has no horizontal scrollbar

### Requirement: Theme compatibility

The addon SHALL keep the diagram legible in both the light and dark Backstage themes.

#### Scenario: Theme switch

- **WHEN** the user switches the Backstage theme while a D2 page is open
- **THEN** the diagram remains legible without a page reload

### Requirement: No effect on other content

The addon SHALL NOT modify content that is not a D2 diagram.

#### Scenario: Page without D2

- **WHEN** a page contains no D2 diagram
- **THEN** the addon makes no change to its content
