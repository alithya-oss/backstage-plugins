# D2 addon

`@alithya-oss/backstage-plugin-techdocs-module-addon-d2` is a TechDocs addon
for the `d2` MkDocs plugin.

The package README is the reference for installation (new and classic frontend
systems), disabling, `mkdocs.yml` settings, prerequisites and limits:
[plugins/techdocs-module-addon-d2/README.md](https://github.com/alithya-oss/backstage-plugins/blob/main/workspaces/architecture-as-code/plugins/techdocs-module-addon-d2/README.md).

See [the index](index.md) for the generator requirements shared by both addons.

## Architecture

The reader sanitizer removes the `<style>` element of every D2 SVG. The addon
adds one stylesheet for D2 themes 0 and 200 to the shadow root, shows the
variant that matches the Backstage theme, and sizes each diagram. It reads no
configuration and makes no request.
