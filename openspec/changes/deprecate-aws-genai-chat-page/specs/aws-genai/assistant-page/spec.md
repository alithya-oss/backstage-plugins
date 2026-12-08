## MODIFIED Requirements

### Requirement: Page availability alongside the historical chat page

The plugin SHALL expose the conversation page on its own route, bound to its own
route ref and mounted per agent, distinct from the route of the historical chat
page. Both pages SHALL remain independently reachable and functional in the same
application, and the new page SHALL be mountable without altering the historical
page's route or behaviour.

The historical chat page is deprecated. It SHALL show, above the conversation, a
notice that says it is deprecated and links to the conversation page for the same
agent. The notice SHALL NOT block using the historical page.

The development application SHALL offer a distinct navigation entry for each of
the two pages, each with its own icon.

#### Scenario: Both pages are reachable

- **WHEN** an application mounts both the historical chat page and the new
  conversation page for the same agent
- **THEN** each is reachable at its own path, and using one leaves the other's
  behaviour unchanged

#### Scenario: The historical page shows the deprecation notice

- **WHEN** the user opens the historical chat page for an agent
- **THEN** a notice above the conversation says the page is deprecated, and its
  link opens the conversation page for the same agent

#### Scenario: The development application shows both entries

- **WHEN** the developer starts the development application
- **THEN** the sidebar shows two distinct entries with distinct icons, one leading
  to the historical chat page and one to the conversation page, and each opens the
  page it names

#### Scenario: The new page is not mounted

- **WHEN** an application upgrades the plugin but mounts only the historical chat
  page
- **THEN** the application behaves as before the upgrade, apart from the
  deprecation notice, whose link is not shown when the conversation page is not
  mounted

#### Scenario: The page is opened for an agent

- **WHEN** the page is opened on a path naming an agent
- **THEN** the conversation, the tool list and the search index list are those of
  that agent, and opening the page for another agent shows that other agent's conversation,
  tools and search indexes
