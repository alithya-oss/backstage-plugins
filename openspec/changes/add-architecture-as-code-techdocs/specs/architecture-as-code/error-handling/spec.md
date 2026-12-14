## Purpose

Defines what the reader shows when a diagram or its script cannot be loaded or
displayed, so a failure never breaks the documentation page.

## ADDED Requirements

### Requirement: Page stays usable

A failure in an addon SHALL NOT prevent the rest of the TechDocs page from rendering
or being navigated.

#### Scenario: Addon throws

- **WHEN** an addon raises an error while processing a page
- **THEN** the page text, navigation and other addons continue to work

### Requirement: LikeC4 script failure

If the LikeC4 script request fails (network error, 401, 403 or 404), the LikeC4
addon SHALL show a visible message in place of the affected views that states the
script could not be loaded, and SHALL log the cause to the browser console.

#### Scenario: Script not found

- **WHEN** the script request returns 404
- **THEN** a message replaces each view and the page remains usable

#### Scenario: Not authorized

- **WHEN** the script request returns 401 or 403
- **THEN** the message indicates access was refused

### Requirement: Unrenderable D2 diagram

If a D2 diagram has no usable SVG after build, the D2 addon SHALL leave the
built content as is and SHALL NOT show a blank frame.

#### Scenario: Empty SVG

- **WHEN** a diagram element contains no SVG content
- **THEN** no empty frame is added and the page is unchanged

### Requirement: Unsupported viewer

If the full viewer cannot start, the LikeC4 addon SHALL keep the inline view and
show a message that the full viewer is unavailable.

#### Scenario: Viewer fails

- **WHEN** opening the full viewer fails
- **THEN** the inline view remains and a message is displayed
