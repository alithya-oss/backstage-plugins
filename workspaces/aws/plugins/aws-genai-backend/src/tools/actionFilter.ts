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
import { LoggerService } from '@backstage/backend-plugin-api';
import { ActionsServiceAction } from '@backstage/backend-plugin-api/alpha';
import { AgentConfig } from '@alithya-oss/backstage-plugins-aws-genai-node';

/** Actions of this plugin are withheld unless an include pattern names them. */
const SELF_PLUGIN_ID = 'aws-genai';

function globToRegExp(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`);
}

function matchesAny(patterns: string[], action: ActionsServiceAction) {
  return patterns.some(pattern => {
    const matcher = globToRegExp(pattern);
    return matcher.test(action.id);
  });
}

/**
 * Resolves the legacy bare names of `genai.agents.<name>.actions` to registry
 * IDs. A name matches the one action whose ID ends in `:<name>`; a name with
 * no match, or several, is reported and skipped.
 */
function resolveLegacyNames(
  names: string[],
  actions: ActionsServiceAction[],
  agentName: string,
  logger: LoggerService,
  warned: Set<string>,
): string[] {
  const warnOnce = (message: string) => {
    if (!warned.has(message)) {
      warned.add(message);
      logger.warn(message);
    }
  };
  const ids: string[] = [];
  for (const name of names) {
    const candidates = actions.filter(
      action => action.id === name || action.id.endsWith(`:${name}`),
    );
    const exact = candidates.filter(action => action.id === name);
    const matches = exact.length === 1 ? exact : candidates;
    if (matches.length === 1) {
      warnOnce(
        `Agent '${agentName}': 'actions' entry '${name}' is deprecated, use 'tools.include: [${matches[0].id}]'`,
      );
      ids.push(matches[0].id);
    } else if (matches.length === 0) {
      warnOnce(
        `Agent '${agentName}': 'actions' entry '${name}' matches no registered action and is skipped`,
      );
    } else {
      warnOnce(
        `Agent '${agentName}': 'actions' entry '${name}' is ambiguous (${matches
          .map(m => m.id)
          .join(', ')}) and is skipped`,
      );
    }
  }
  return ids;
}

/**
 * Selects the registry actions an agent may use. By default that is every
 * action except destructive ones and those of this plugin. An include pattern
 * that names such an action opts it in. Exclude wins over include.
 *
 * `warned` remembers the legacy warnings already logged.
 */
export function selectActions(
  actions: ActionsServiceAction[],
  agentConfig: Pick<AgentConfig, 'name' | 'actions' | 'actionFilter'>,
  logger: LoggerService,
  warned: Set<string> = new Set(),
): ActionsServiceAction[] {
  const legacy = agentConfig.actions ?? [];
  let filter = agentConfig.actionFilter;
  if (filter && legacy.length > 0) {
    const message = `Agent '${agentConfig.name}': 'actions' is ignored because 'tools' is set`;
    if (!warned.has(message)) {
      warned.add(message);
      logger.warn(message);
    }
  } else if (!filter && legacy.length > 0) {
    filter = {
      include: resolveLegacyNames(
        legacy,
        actions,
        agentConfig.name,
        logger,
        warned,
      ),
    };
  }
  const { include, exclude, attributes } = filter ?? {};
  return actions.filter(action => {
    if (exclude && matchesAny(exclude, action)) {
      return false;
    }
    const included = include ? matchesAny(include, action) : undefined;
    if (included === false) {
      return false;
    }
    if (
      attributes &&
      Object.entries(attributes).some(
        ([key, value]) =>
          value !== undefined &&
          action.attributes[key as keyof typeof action.attributes] !== value,
      )
    ) {
      return false;
    }
    if (included) {
      return true;
    }
    if (action.pluginId === SELF_PLUGIN_ID) {
      return false;
    }
    return !(
      action.attributes.destructive && attributes?.destructive === undefined
    );
  });
}
