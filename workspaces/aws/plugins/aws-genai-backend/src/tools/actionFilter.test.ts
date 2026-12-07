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
import { mockServices } from '@backstage/backend-test-utils';
import { ActionsServiceAction } from '@backstage/backend-plugin-api/alpha';
import { selectActions } from './actionFilter';

const action = (
  pluginId: string,
  name: string,
  attributes: Partial<ActionsServiceAction['attributes']> = {},
): ActionsServiceAction => ({
  id: `${pluginId}:${name}`,
  pluginId,
  name,
  title: name,
  description: `${name} description`,
  schema: { input: { type: 'object' }, output: { type: 'object' } },
  attributes: {
    readOnly: false,
    destructive: false,
    idempotent: false,
    ...attributes,
  },
});

const registry = [
  action('catalog', 'get-catalog-entity', { readOnly: true }),
  action('catalog', 'unregister-entity', { destructive: true }),
  action('scaffolder', 'execute-template'),
  action('scaffolder', 'get-entity', { readOnly: true }),
  action('aws-genai', 'invoke-agent', { readOnly: true }),
];

const ids = (actions: ActionsServiceAction[]) => actions.map(a => a.id);

describe('selectActions', () => {
  const logger = mockServices.logger.mock();
  const select = (
    config: Parameters<typeof selectActions>[1],
    warned = new Set<string>(),
  ) => ids(selectActions(registry, config, logger, warned));
  const base = { name: 'a', actions: [] as string[] };

  beforeEach(() => jest.clearAllMocks());

  it('offers every plugin source except destructive and own actions by default', () => {
    expect(select(base)).toEqual([
      'catalog:get-catalog-entity',
      'scaffolder:execute-template',
      'scaffolder:get-entity',
    ]);
  });

  it('applies include, exclude and attributes, exclude winning over include', () => {
    expect(
      select({ ...base, actionFilter: { include: ['scaffolder:*'] } }),
    ).toEqual(['scaffolder:execute-template', 'scaffolder:get-entity']);
    expect(
      select({
        ...base,
        actionFilter: {
          include: ['scaffolder:*'],
          exclude: ['scaffolder:execute-*'],
        },
      }),
    ).toEqual(['scaffolder:get-entity']);
    expect(
      select({ ...base, actionFilter: { attributes: { readOnly: true } } }),
    ).toEqual(['catalog:get-catalog-entity', 'scaffolder:get-entity']);
  });

  it('opts destructive and own actions in only explicitly', () => {
    expect(
      select({ ...base, actionFilter: { include: ['catalog:unregister-*'] } }),
    ).toEqual(['catalog:unregister-entity']);
    expect(
      select({ ...base, actionFilter: { attributes: { destructive: true } } }),
    ).toEqual(['catalog:unregister-entity']);
    expect(
      select({ ...base, actionFilter: { include: ['aws-genai:*'] } }),
    ).toEqual(['aws-genai:invoke-agent']);
    expect(
      select({
        ...base,
        actionFilter: {
          include: ['catalog:unregister-*'],
          exclude: ['catalog:*'],
        },
      }),
    ).toEqual([]);
  });

  it('maps legacy names to registry ids, warns, and skips unknown or ambiguous names', () => {
    const warned = new Set<string>();
    expect(
      select(
        {
          name: 'a',
          actions: ['execute-template', 'get-entity', 'missing'],
        },
        warned,
      ),
    ).toEqual(['scaffolder:execute-template', 'scaffolder:get-entity']);
    const warnings = logger.warn.mock.calls.map(c => String(c[0]));
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("'execute-template' is deprecated"),
        expect.stringContaining("'get-entity' is deprecated"),
        expect.stringContaining("'missing' matches no registered action"),
      ]),
    );

    const ambiguous = [
      action('catalog', 'get-entity'),
      action('scaffolder', 'get-entity'),
    ];
    expect(
      ids(
        selectActions(
          ambiguous,
          { name: 'a', actions: ['get-entity'] },
          logger,
          new Set(),
        ),
      ),
    ).toEqual([]);
    expect(String(logger.warn.mock.calls.at(-1)?.[0])).toContain('ambiguous');
  });

  it('warns once per message, and ignores legacy actions when tools is set', () => {
    const warned = new Set<string>();
    const config = {
      name: 'a',
      actions: ['execute-template'],
      actionFilter: { include: ['catalog:get-*'] },
    };
    expect(select(config, warned)).toEqual(['catalog:get-catalog-entity']);
    select(config, warned);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("'actions' is ignored because 'tools' is set"),
    );
  });
});
