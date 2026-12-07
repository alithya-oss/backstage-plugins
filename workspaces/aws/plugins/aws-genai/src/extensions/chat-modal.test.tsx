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
import { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { chatModalApiRef, DefaultChatModalApi } from '../api';
import { useEntityChatMenuItem } from './chat-modal';

describe('entity chat menu item', () => {
  it('opens the chat modal with the entity it is shown for', () => {
    const api = new DefaultChatModalApi();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <TestApiProvider apis={[[chatModalApiRef, api]]}>
        <EntityProvider
          entity={{
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Component',
            metadata: { name: 'payments' },
          }}
        >
          {children}
        </EntityProvider>
      </TestApiProvider>
    );
    const { result } = renderHook(() => useEntityChatMenuItem(), { wrapper });
    expect(result.current.title).toBe('Ask the assistant');
    result.current.onClick();
    expect(api.getState()).toMatchObject({
      isOpen: true,
      request: {
        surface: 'entity',
        context: { kind: 'entity', entityRef: 'component:default/payments' },
      },
    });
  });
});
