# @alithya-oss/backstage-plugin-techdocs-module-addon-likec4

## 0.3.0

### Minor Changes

- 8abc4fb: The addon can now embed the full LikeC4 viewer built by `likec4 build`. Publish the viewer in the docs site and add a `<div data-likec4-viewer="path/to/index.html">` placeholder to a page; the addon shows the viewer in its place.

## 0.2.0

### Minor Changes

- c508039: Add the first release of the D2 and LikeC4 TechDocs addons. This release only registers the addons (new frontend system module and `./legacy` entry point). Diagram rendering follows in later releases.
- 64d77cf: The LikeC4 addon now loads the web component script built by `mkdocs-likec4`, sizes the `likec4-view` elements, and shows a message when the script cannot be loaded. The reader needs the two `techdocs.sanitizer` custom element settings described in the README.
