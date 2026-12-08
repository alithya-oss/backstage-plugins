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
import {
  ChatEvent,
  ConversationSource,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import {
  GenaiSource,
  GenaiSourceExtractor,
} from '@alithya-oss/backstage-plugins-aws-genai-node';

/** Most sources one tool call may contribute. */
const MAX_SOURCES_PER_CALL = 10;
/** Most sources one answer may cite. */
const MAX_SOURCES_PER_RUN = 50;

function globToRegExp(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`);
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Only `http(s)` URLs and paths relative to the app are kept. */
function safeUrl(url: string | undefined): string | undefined {
  if (!url) {
    return undefined;
  }
  return /^https?:\/\//i.test(url) || /^\/(?!\/)/.test(url) ? url : undefined;
}

function toSource(
  source: GenaiSource,
  toolCallId: string,
): ConversationSource | undefined {
  if (typeof source?.title !== 'string' || typeof source.kind !== 'string') {
    return undefined;
  }
  const url = safeUrl(source.url);
  const key = source.entityRef ?? url ?? source.title;
  return {
    id: `${source.kind}:${key}`,
    kind: source.kind,
    title: source.title,
    ...(url && { url }),
    ...(source.entityRef && { entityRef: source.entityRef }),
    ...(source.snippet && { snippet: source.snippet }),
    toolCallId,
  };
}

/** @internal */
export interface ExtractSourcesOptions {
  extractors: GenaiSourceExtractor[];
  logger: LoggerService;
  /** The ID of the action behind a tool name, when the registry knows it. */
  resolveActionId?: (toolName: string) => Promise<string | undefined>;
  /**
   * Tool calls a resumed run continues. Their `ToolEvent` went out with the
   * run that paused.
   */
  known?: { id: string; name: string; input: string }[];
}

/**
 * Passes a run's events through and follows each successful tool result with a
 * `SourceEvent` per source the matching extractors find in it. Sources already
 * cited in the run are not repeated.
 *
 * An extractor that throws is logged at `warn` and finds nothing: a run never
 * fails because of its sources.
 *
 * @internal
 */
export function extractSources(
  source: ReadableStream<ChatEvent>,
  options: ExtractSourcesOptions,
): ReadableStream<ChatEvent> {
  const { extractors, logger, resolveActionId } = options;
  const matchers = extractors.map(extractor => ({
    extractor,
    patterns: extractor.tools.map(globToRegExp),
  }));
  const calls = new Map(
    (options.known ?? []).map(call => [call.id, call] as const),
  );
  const cited = new Set<string>();
  return source.pipeThrough(
    new TransformStream<ChatEvent, ChatEvent>({
      async transform(event, controller) {
        controller.enqueue(event);
        if (event.type === 'ToolEvent' && event.id) {
          calls.set(event.id, {
            id: event.id,
            name: event.name,
            input: event.input,
          });
          return;
        }
        if (event.type !== 'ToolResultEvent' || event.isError) {
          return;
        }
        const call = calls.get(event.id);
        if (!call || matchers.length === 0) {
          return;
        }
        let actionId: string | undefined;
        try {
          actionId = await resolveActionId?.(call.name);
        } catch (error) {
          logger.warn(`Could not resolve the action of ${call.name}: ${error}`);
        }
        const found: ConversationSource[] = [];
        for (const { extractor, patterns } of matchers) {
          const target = actionId ?? call.name;
          if (!patterns.some(pattern => pattern.test(target))) {
            continue;
          }
          try {
            const sources = await extractor.extract({
              toolName: call.name,
              ...(actionId && { actionId }),
              input: parse(call.input),
              output: parse(event.output),
            });
            for (const item of (Array.isArray(sources) ? sources : []).slice(
              0,
              MAX_SOURCES_PER_CALL,
            )) {
              const converted = toSource(item, call.id);
              if (
                converted &&
                !cited.has(converted.id) &&
                cited.size < MAX_SOURCES_PER_RUN
              ) {
                cited.add(converted.id);
                found.push(converted);
              }
            }
          } catch (error) {
            logger.warn(
              `Source extractor for ${target} failed, its sources are skipped: ${error}`,
            );
          }
        }
        for (const item of found) {
          controller.enqueue({ type: 'SourceEvent', ...item });
        }
      },
    }),
  );
}
