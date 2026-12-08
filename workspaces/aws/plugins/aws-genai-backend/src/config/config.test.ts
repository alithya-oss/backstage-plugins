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

import { ConfigReader } from '@backstage/config';
import {
  readAgentSuggestions,
  readAgentsConfig,
  readChatContextAnnotations,
  readSearchIndexes,
} from './config';

describe('readChatContextAnnotations', () => {
  it('defaults to none and reads the configured keys', () => {
    expect(readChatContextAnnotations(new ConfigReader({}))).toEqual([]);
    expect(
      readChatContextAnnotations(
        new ConfigReader({
          genai: { chatModal: { contextAnnotations: ['a/b'] } },
        }),
      ),
    ).toEqual(['a/b']);
  });
});

describe('readSearchIndexes', () => {
  it('lists the configured indexes', () => {
    const config = new ConfigReader({
      genai: {
        search: {
          indexes: [
            { type: 'techdocs', title: 'Docs', actions: ['search-techdocs'] },
            { type: 'adr' },
          ],
        },
      },
    });

    expect(readSearchIndexes(config)).toEqual([
      { type: 'techdocs', title: 'Docs', actions: ['search-techdocs'] },
      { type: 'adr', title: 'adr', actions: [] },
    ]);
  });

  it.each([{}, { genai: {} }, { genai: { search: {} } }])(
    'returns the indexes covered by the built-in actions when none is configured',
    data => {
      expect(readSearchIndexes(new ConfigReader(data))).toEqual([
        {
          type: 'software-catalog',
          title: 'Software Catalog',
          actions: ['search-catalog'],
        },
        {
          type: 'techdocs',
          title: 'TechDocs',
          actions: ['search-techdocs', 'read-techdocs'],
        },
      ]);
    },
  );
});

describe('readAgentsConfig', () => {
  const agent = { description: 'd', prompt: 'p' };

  it('reads tools as a toolkit list, or as a filter over the actions registry', () => {
    const config = new ConfigReader({
      genai: {
        agents: {
          list: {
            ...agent,
            tools: ['agent:other'],
            actions: ['search-catalog'],
          },
          filter: {
            ...agent,
            tools: {
              include: ['catalog:*'],
              exclude: ['catalog:unregister-*'],
              attributes: { destructive: false },
            },
          },
          none: agent,
        },
      },
    });
    const [list, filter, none] = readAgentsConfig(config);
    expect(list).toMatchObject({
      tools: ['agent:other'],
      actions: ['search-catalog'],
    });
    expect(filter.tools).toEqual([]);
    expect(filter.actionFilter).toEqual({
      include: ['catalog:*'],
      exclude: ['catalog:unregister-*'],
      attributes: { destructive: false },
    });
    expect(none.actionFilter).toBeUndefined();
  });
});

describe('readAgentSuggestions', () => {
  it('defaults to none, reads the settings and rejects what is out of bounds', () => {
    expect(readAgentSuggestions(new ConfigReader({}))).toEqual({
      suggestions: [],
      followUps: { enabled: false },
    });
    expect(
      readAgentSuggestions(
        new ConfigReader({
          suggestions: ['What can you do?'],
          followUps: { enabled: true, model: 'small' },
        }),
      ),
    ).toEqual({
      suggestions: ['What can you do?'],
      followUps: { enabled: true, model: 'small' },
    });
    expect(() =>
      readAgentSuggestions(
        new ConfigReader({ suggestions: ['1', '2', '3', '4', '5', '6', '7'] }),
      ),
    ).toThrow(/at most 6/);
    expect(() =>
      readAgentSuggestions(
        new ConfigReader({ suggestions: ['x'.repeat(201)] }),
      ),
    ).toThrow(/between 1 and 200/);
    expect(() =>
      readAgentSuggestions(new ConfigReader({ suggestions: [' '] })),
    ).toThrow(/between 1 and 200/);
  });
});
