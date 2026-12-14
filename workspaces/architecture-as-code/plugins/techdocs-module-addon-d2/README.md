# @alithya-oss/backstage-plugin-techdocs-module-addon-d2

A TechDocs addon that renders the D2 diagrams built by `mkdocs-d2-plugin`.

> This release registers the addon only. Rendering is added in a later release.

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
