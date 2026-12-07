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

import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import type {
  AgentToolDescriptor,
  ConversationSummary,
  SearchIndexDescriptor,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef } from '../../api';

/** A remote list as the side panel shows it. */
export interface CatalogState<T> {
  items: T[];
  isLoading: boolean;
  error: Error | undefined;
  /** Reads the list again. */
  retry: () => void;
}

/**
 * Reads a list for the current agent. A failure is state, never a throw: the
 * conversation does not depend on any of these lists.
 */
function useCatalog<T>(load: () => Promise<T[]>, key: string): CatalogState<T> {
  const [items, setItems] = useState<T[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | undefined>();
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let current = true;
    setIsLoading(true);
    loadRef
      .current()
      .then(result => {
        if (current) {
          setItems(result);
          setError(undefined);
        }
      })
      .catch(caught => {
        if (current) {
          setItems([]);
          setError(
            caught instanceof Error ? caught : new Error(String(caught)),
          );
        }
      })
      .finally(() => {
        if (current) {
          setIsLoading(false);
        }
      });
    return () => {
      current = false;
    };
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt(count => count + 1), []);
  return { items, isLoading, error, retry };
}

/** The tools the agent may use. */
export function useAgentTools(
  agent: string,
): CatalogState<AgentToolDescriptor> {
  const api = useApi(agentApiRef);
  return useCatalog(() => api.getAgentTools(agent), agent);
}

/** The search indexes a run of the agent may reach. */
export function useSearchIndexes(
  agent: string,
): CatalogState<SearchIndexDescriptor> {
  const api = useApi(agentApiRef);
  return useCatalog(() => api.getSearchIndexes(agent), agent);
}

/**
 * The signed-in user's conversations with the agent, most recent activity
 * first whatever order the backend answered in.
 */
export function useConversations(
  agent: string,
): CatalogState<ConversationSummary> {
  const api = useApi(agentApiRef);
  const state = useCatalog(
    async () =>
      [...(await api.getConversations(agent))].sort(
        (a, b) => Date.parse(b.lastActivity) - Date.parse(a.lastActivity),
      ),
    agent,
  );
  return state;
}
