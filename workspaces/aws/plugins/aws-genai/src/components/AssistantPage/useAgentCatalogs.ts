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
  AgentModelStatus,
  AgentToolDescriptor,
  ConversationSummary,
  SearchIndexDescriptor,
} from '@alithya-oss/backstage-plugins-aws-genai-common';
import { agentApiRef } from '../../api';

/** A remote list as the page shows it. */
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

/** The prompts the agent offers before a conversation has begun. */
export function useAgentSuggestions(agent: string): CatalogState<string> {
  const api = useApi(agentApiRef);
  return useCatalog(async () => api.getAgentSuggestions(agent), agent);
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
/** The model status of the agent, and the opt-in connection check. */
export interface ModelStatusState {
  status: AgentModelStatus | undefined;
  isLoading: boolean;
  error: Error | undefined;
  /** Reads the configured status again. */
  retry: () => void;
  /** Probes the model service. Runs only when called, never on its own. */
  check: () => void;
  isChecking: boolean;
  checkError: Error | undefined;
}
/**
 * The configured model of the agent. A failure is state, like the lists. The
 * connection check runs only when the user asks for it.
 */
export function useModelStatus(agent: string): ModelStatusState {
  const api = useApi(agentApiRef);
  const state = useCatalog(
    async () => [await api.getModelStatus(agent)],
    agent,
  );
  const [checked, setChecked] = useState<AgentModelStatus | undefined>();
  const [isChecking, setIsChecking] = useState(false);
  const [checkError, setCheckError] = useState<Error | undefined>();
  useEffect(() => {
    setChecked(undefined);
    setCheckError(undefined);
  }, [agent]);
  const check = useCallback(() => {
    setIsChecking(true);
    setCheckError(undefined);
    api
      .checkModel(agent)
      .then(setChecked)
      .catch(caught =>
        setCheckError(
          caught instanceof Error ? caught : new Error(String(caught)),
        ),
      )
      .finally(() => setIsChecking(false));
  }, [api, agent]);
  return {
    status: checked ?? state.items[0],
    isLoading: state.isLoading,
    error: state.error,
    retry: state.retry,
    check,
    isChecking,
    checkError,
  };
}
