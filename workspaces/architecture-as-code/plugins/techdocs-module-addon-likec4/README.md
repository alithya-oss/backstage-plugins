# @alithya-oss/backstage-plugin-techdocs-module-addon-likec4

A TechDocs addon that renders the LikeC4 views built by `mkdocs-likec4`.

> This release registers the addon only. Rendering is added in a later release.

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
