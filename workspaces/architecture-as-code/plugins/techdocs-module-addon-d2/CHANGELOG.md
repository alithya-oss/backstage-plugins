# @alithya-oss/backstage-plugin-techdocs-module-addon-d2

## 0.2.0

### Minor Changes

- e390bde: The D2 addon now renders `mkdocs-d2-plugin` diagrams in the TechDocs reader. It restores the theme colours that the reader removes (D2 themes 0 and 200), follows the active Backstage theme, picks the matching light or dark variant, and sizes each diagram to the content column.
- c508039: Add the first release of the D2 and LikeC4 TechDocs addons. This release only registers the addons (new frontend system module and `./legacy` entry point). Diagram rendering follows in later releases.
