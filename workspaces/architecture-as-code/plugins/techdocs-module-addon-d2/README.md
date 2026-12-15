# @alithya-oss/backstage-plugin-techdocs-module-addon-d2

A TechDocs addon that displays the D2 diagrams built by
[`mkdocs-d2-plugin`](https://github.com/landmaj/mkdocs-d2-plugin) with their
theme colours, in the light and dark Backstage themes.

## Why an addon is needed

`mkdocs-d2-plugin` inlines each diagram as an SVG while MkDocs builds the site.
The TechDocs reader sanitizes every page and removes all `<style>` elements,
including the one inside each D2 SVG that holds the theme colours. Without this
addon the diagram structure is intact but shapes and text have no colours.

The addon restores the colours for D2 themes 0 (light) and 200 (dark), shows the
variant that matches the active Backstage theme, and scales each diagram to the
content column. It renders nothing itself and only touches `.d2` containers that
contain an SVG. Pages without D2 diagrams are left unchanged.

## Install

New frontend system:

```ts
import { techDocsD2AddonModule } from '@alithya-oss/backstage-plugin-techdocs-module-addon-d2';

export default createApp({ features: [techDocsD2AddonModule] });
```

Classic frontend system:

```tsx
import { D2Addon } from '@alithya-oss/backstage-plugin-techdocs-module-addon-d2/legacy';

<TechDocsAddons>
  <D2Addon />
</TechDocsAddons>;
```

To disable the addon in the new frontend system without removing the package:

```yaml
app:
  extensions:
    - addon:techdocs/d2:
        disabled: true
```

## Build side (generator)

The diagrams are produced when the site is built, not in the browser.

- Python packages: `mkdocs-techdocs-core` and `mkdocs-d2-plugin`.
- Binary: [`d2`](https://d2lang.com) 0.6.3 or later, on the `PATH` of the
  generator.
- `mkdocs.yml`:

  ```yaml
  plugins:
    - techdocs-core
    - d2:
        theme: 0
        dark_theme: 200
  ```

- `app-config.yaml`: the TechDocs generator removes MkDocs plugins that are not
  in its allow-list, so `d2` must be added:

  ```yaml
  techdocs:
    generator:
      mkdocs:
        dangerouslyAllowAdditionalPlugins: ['d2']
  ```

  When the build runs outside Backstage (`techdocs.builder: external`,
  `techdocs-cli generate`), the same allow-list applies through the CLI.
  This setting is instance-wide: enable it only when every TechDocs source is
  trusted.

The reader needs no setting for D2.

## Limits

- Only D2 themes **0** and **200** get exact colours. A page built with another
  `theme` or `dark_theme` id stays legible but uses the palette of theme 0 or 200. Colours set explicitly in a `.d2` source are kept.
- The font that D2 embeds in the SVG is also removed by the reader, so text uses
  the Backstage font. A label can be slightly wider than its box.
- Light and dark variants: the addon picks the variant from the active Backstage
  theme. Without `dark_theme` in `mkdocs.yml`, the single diagram is recoloured
  with the palette of the active theme.
- The addon adds one `<style>` element to the reader. A `style-src` Content
  Security Policy stricter than the Backstage default (`'self' 'unsafe-inline'`)
  must allow it.
- If a diagram must keep its exact build-time look, emit it as an image
  (`<img src="diagram.svg">`): the browser applies the SVG's own style.

## Does the Backstage theme reach `data-md-color-scheme`?

No. A search of `@backstage/plugin-techdocs` 1.20.0 finds no code that sets
`data-md-color-scheme`; the attribute only exists if the built MkDocs page
carries it, so it reflects the build, not the Backstage theme. The addon does
not read it. It sets the variant from `appThemeApiRef` and sets `display` on
`.d2-light` and `.d2-dark` itself, which also overrides the visibility rule of
`mkdocs-d2-plugin`'s stylesheet. This was checked in the source, not in a
browser; the visual check belongs to the Verify step.

## Development

The theme rules in `src/d2Theme.ts` are generated from the D2 theme catalog.
To regenerate them (needs the `d2` binary):

```bash
yarn generate:d2-theme
```

The HTML fixtures in `src/d2Fixtures.ts` are real `mkdocs-d2-plugin` output.
To regenerate them (needs `mkdocs`, `mkdocs-d2-plugin` and `d2`):

```bash
yarn generate:d2-fixtures
```

`src/sanitizer.contract.test.ts` passes the fixtures through DOMPurify with the
reader's options. If a change in the TechDocs reader keeps the SVG `<style>`,
that test fails and the stylesheet can be dropped.
