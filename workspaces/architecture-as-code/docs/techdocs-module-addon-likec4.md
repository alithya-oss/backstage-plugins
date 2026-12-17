# LikeC4 addon

`@alithya-oss/backstage-plugin-techdocs-module-addon-likec4` is a TechDocs addon
for the `likec4` MkDocs plugin.

The package README is the reference for installation (new and classic frontend
systems), disabling, `mkdocs.yml` settings, prerequisites and limits:
[plugins/techdocs-module-addon-likec4/README.md](https://github.com/alithya-oss/backstage-plugins/blob/main/workspaces/architecture-as-code/plugins/techdocs-module-addon-likec4/README.md).

See [the index](index.md) for the generator requirements shared by both addons.

## Architecture

`mkdocs-likec4` emits `likec4-view` custom elements and a script that defines
them. The reader sanitizer needs two `techdocs.sanitizer` keys to keep these
elements. The addon builds the script URL from the entity reference and the
TechDocs storage URL (never from page content), loads it once per site, sizes
each view, and replaces a view with a message when the script fails to load.
