/*
 * Copyright 2026 The Alithya Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { lazy, Suspense } from 'react';
import {
  ApiBlueprint,
  AppRootElementBlueprint,
  useApi,
} from '@backstage/frontend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { EntityContextMenuItemBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { RiSparklingLine } from '@remixicon/react';
import { chatModalApiRef, DefaultChatModalApi } from '../api';

export const chatModalApi = ApiBlueprint.make({
  name: 'chat-modal',
  params: defineParams =>
    defineParams({
      api: chatModalApiRef,
      deps: {},
      factory: () => new DefaultChatModalApi(),
    }),
});
const LazyChatModalHost = lazy(() =>
  import('../components/ChatModal/ChatModalHost').then(m => ({
    default: m.ChatModalHost,
  })),
);
const ChatModalHostLoader = () => (
  <Suspense fallback={null}>
    <LazyChatModalHost />
  </Suspense>
);
export const chatModalHost = AppRootElementBlueprint.make({
  name: 'chat-modal',
  params: {
    element: <ChatModalHostLoader />,
  },
});
/** Entry of the "Ask the assistant" item of the entity page menu. */
export function useEntityChatMenuItem() {
  const api = useApi(chatModalApiRef);
  const { entity } = useEntity();
  return {
    title: 'Ask the assistant',
    onClick: () =>
      api.open({
        surface: 'entity',
        context: { kind: 'entity', entityRef: stringifyEntityRef(entity) },
      }),
  };
}
export const entityChatMenuItem = EntityContextMenuItemBlueprint.make({
  name: 'chat-modal',
  params: {
    icon: <RiSparklingLine />,
    useProps: useEntityChatMenuItem,
  },
});
