# aws-genai/sources-and-tool-ui Specification

## Purpose

Defines how sources found in tool results are listed under an answer, and how a tool call renders with a registered component or the generic card.

## Requirements

### Requirement: Sources

The page SHALL list deduplicated sources extracted from tool results under the answer, linking only http(s) and relative paths.

#### Scenario: TechDocs search

- **WHEN** a TechDocs search tool returns results
- **THEN** each result appears once as a numbered source

### Requirement: Tool UI

A tool call SHALL render with a registered component for its action id, and with the generic card when none matches or the component fails.

#### Scenario: Throwing component

- **WHEN** a tool UI throws
- **THEN** the generic card renders
