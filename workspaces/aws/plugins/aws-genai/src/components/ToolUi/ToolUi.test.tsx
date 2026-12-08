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
import { screen } from '@testing-library/react';
import {
  renderInTestApp,
  mockApis,
  TestApiProvider,
} from '@backstage/test-utils';
import { configApiRef } from '@backstage/core-plugin-api';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { assistantToolUiApiRef } from '../../api';
import { ToolUi, ToolUiContext } from './ToolUi';
import type { ToolUiRegistration } from './types';

const config = mockApis.config({
  data: { app: { baseUrl: 'http://localhost:3000' } },
});

function props(overrides: Record<string, unknown>) {
  return {
    type: 'tool-call',
    toolCallId: 'c1',
    toolName: 'get-catalog-entity',
    args: {},
    argsText: '{"name":"payments"}',
    status: { type: 'complete' },
    respondToApproval: jest.fn(),
    ...overrides,
  } as any;
}

function render(
  element: JSX.Element,
  registrations: ToolUiRegistration[] = [],
) {
  return renderInTestApp(
    <TestApiProvider
      apis={[
        [configApiRef, config],
        [assistantToolUiApiRef, { getRegistrations: () => registrations }],
      ]}
    >
      <ToolUiContext.Provider
        value={{
          actionIds: new Map([
            ['get-catalog-entity', 'catalog:get-catalog-entity'],
            ['lookup', 'my-plugin:lookup'],
          ]),
        }}
      >
        {element}
      </ToolUiContext.Provider>
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
}

describe('ToolUi', () => {
  it('renders a catalog entity result with the built-in view, and the generic card for anything else', async () => {
    const entity = {
      kind: 'Component',
      metadata: { name: 'payments', description: 'Takes money' },
    };
    await render(<ToolUi {...props({ result: JSON.stringify(entity) })} />);
    expect(await screen.findByText('Takes money')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/catalog/default/component/payments',
    );
    expect(screen.queryByText('Done')).toBeNull();
  });

  it('falls back to the generic card when the result does not fit the view', async () => {
    await render(<ToolUi {...props({ result: '{"unexpected":true}' })} />);
    expect(await screen.findByText('Done')).toBeInTheDocument();
    expect(screen.getByText('Result')).toBeInTheDocument();
  });

  it('uses a registered component by action id, ahead of the generic card', async () => {
    const registration: ToolUiRegistration = {
      tools: ['my-plugin:*'],
      component: async () => () => <div>custom view</div>,
    };
    await render(<ToolUi {...props({ toolName: 'lookup', result: '{}' })} />, [
      registration,
    ]);
    expect(await screen.findByText('custom view')).toBeInTheDocument();
  });

  it('falls back to the generic card when a registered component throws or fails to load', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const throwing: ToolUiRegistration = {
      tools: ['my-plugin:lookup'],
      component: async () => () => {
        throw new Error('broken');
      },
    };
    const missing: ToolUiRegistration = {
      tools: ['other'],
      component: async () => {
        throw new Error('chunk failed');
      },
    };
    await render(
      <>
        <ToolUi {...props({ toolName: 'lookup', result: '{}' })} />
        <ToolUi {...props({ toolName: 'other', result: '{}' })} />
      </>,
      [throwing, missing],
    );
    expect(await screen.findAllByText('Done')).toHaveLength(2);
    error.mockRestore();
  });

  it('keeps the generic card while a call runs, failed or waits for approval', async () => {
    const registration: ToolUiRegistration = {
      tools: ['my-plugin:lookup'],
      component: async () => () => <div>custom view</div>,
    };
    await render(
      <>
        <ToolUi {...props({ toolName: 'lookup' })} />
        <ToolUi
          {...props({ toolName: 'lookup', result: 'x', isError: true })}
        />
        <ToolUi
          {...props({
            toolName: 'lookup',
            result: '{}',
            approval: { id: 'a1' },
          })}
        />
      </>,
      [registration],
    );
    expect(await screen.findByText('Running')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText('Awaiting approval')).toBeInTheDocument();
    expect(screen.queryByText('custom view')).toBeNull();
  });
});
