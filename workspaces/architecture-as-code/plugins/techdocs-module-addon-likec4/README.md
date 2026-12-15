# @alithya-oss/backstage-plugin-techdocs-module-addon-likec4

A TechDocs addon that displays the [LikeC4](https://likec4.dev) views built by
[`mkdocs-likec4`](https://github.com/doubleSlashde/mkdocs-likec4).

`mkdocs-likec4` turns each `likec4-view` code fence into a web component and
writes the script that defines it into the built site. The addon loads that
script from the TechDocs storage of the current entity (once per page), sizes
the views, and shows a message in place of the views if the script cannot be
loaded. It makes no request on a page without views.

The addon does not install or run `mkdocs-likec4`. Your TechDocs build does (see
[Prerequisites](#prerequisites)).

## Install

New frontend system:

```ts
import { techDocsLikeC4AddonModule } from '@alithya-oss/backstage-plugin-techdocs-module-addon-likec4';

export default createApp({ features: [techDocsLikeC4AddonModule] });
```

Classic frontend system:

```tsx
import { LikeC4Addon } from '@alithya-oss/backstage-plugin-techdocs-module-addon-likec4/legacy';

<TechDocsAddons>
  <LikeC4Addon />
</TechDocsAddons>;
```

To turn the addon off in a new frontend system app, disable its extension in
`app-config.yaml`:

```yaml
app:
  extensions:
    - addon:techdocs/likec4:
        disabled: true
```

## Reader configuration

The TechDocs reader removes custom elements before any addon runs. Without the
two keys below the `likec4-view` elements are removed from the page and nothing
is displayed, with no error. Add both keys to `app-config.yaml`:

```yaml
techdocs:
  sanitizer:
    allowedCustomElementTagNameRegExp: '^(likec4|my-project)-view$'
    allowedCustomElementAttributeNameRegExp: '^(view-id|browser|dynamic-variant|color-scheme|data-likec4-auto-scheme)$'
```

- Replace `my-project` with the names of your LikeC4 projects (the `name` in
  `likec4.config.json`). A project `shop` produces `<shop-view>` elements.
- Both keys apply to the whole reader. If you use other custom elements, merge
  their patterns into the same expressions.
- The addon cannot detect this misconfiguration: the element and the script tag
  are both removed before the addon runs. If views do not show, check these keys
  first.

## Prerequisites

Build side, on the machine that runs `techdocs-cli generate` or the TechDocs
generator:

- Python packages `mkdocs-techdocs-core` and `mkdocs-likec4`.
- Node.js 22.12 or later and the `likec4` CLI.
- `graphviz`, only if you set `use_dot: true`.
- A LikeC4 project: a `likec4.config.json` at or above the page, or
  `project=<name>` on the fence.

`mkdocs.yml`:

```yaml
plugins:
  - techdocs-core
  - likec4
```

Page:

````markdown
```likec4-view
index
```
````

The generator removes MkDocs plugins that are not on its allow-list. Add
`likec4` to it:

```yaml
techdocs:
  generator:
    mkdocs:
      dangerouslyAllowAdditionalPlugins: ['likec4']
```

This setting applies to the **whole instance**: enable it only when every
TechDocs source is trusted. When the build runs outside Backstage
(`techdocs.builder: external`), pass the same plugin through the CLI
(`--defaultPlugin`).

## How it works

- Elements `likec4-view` (root project) and `{project}-view` that carry a
  `view-id` attribute are the views. A project name must match
  `^[a-z][a-z0-9_-]*$`, otherwise the element is ignored.
- The script URL is built from the entity reference and the TechDocs storage
  URL: `{storage}/{namespace}/{kind}/{name}/assets/mkdocs_likec4/likec4_views[_{project}].js`.
  It never comes from page content. It is loaded with a same-origin
  `<script src>` so that the TechDocs cookie authenticates the request and the
  default `script-src 'self'` policy is respected.
- Each URL is loaded once for the lifetime of the browser page. A failed URL is
  forgotten, so a later page retries.
- Each view gets `display: block; width: 100%`. Once LikeC4 has drawn it, a wide
  view takes its own height and a tall one takes `min(85vh, 1000px)`.
- If the script fails, a message replaces each affected view ("could not be
  loaded", or "access was refused" for 401 and 403) and the cause is logged to
  the console. The rest of the page keeps working. The addon repeats the request
  once to learn the status code, because a `<script>` error carries none.

### Limits

- The script is code from the documentation site. It runs with the page's
  privileges, like any other content published by the team that owns the entity.
  Only enable the addon for TechDocs sources you trust.
- A custom element can be defined once per browser page. When you open another
  entity that has a LikeC4 project of the same name without reloading, the first
  definition stays. Reload the page to see the views of the second entity.
- The full LikeC4 viewer (`likec4 build`) is not supported. The views support the
  `browser=true` option of `mkdocs-likec4`.
- Colour scheme: the addon does not change the `color-scheme` attribute that
  `mkdocs-likec4` sets (`auto` follows the MkDocs palette, `color_scheme:
light|dark` pins it). Whether `auto` follows the Backstage theme inside the
  reader is not verified yet.

## Tests and fixtures

`src/sanitizer.contract.test.ts` runs real `mkdocs-likec4` output through
DOMPurify with the reader's options. It checks that the views are removed
without the two settings and kept with them. If TechDocs changes its sanitizer,
this test fails.

To rebuild the fixtures (needs `mkdocs`, `mkdocs-likec4` and the `likec4` CLI):

```sh
cd workspaces/architecture-as-code/plugins/techdocs-module-addon-likec4
./scripts/capture-fixtures.sh
```

The model in `src/__fixtures__/model/` is a minimal one. The workspace example
model can replace it.
