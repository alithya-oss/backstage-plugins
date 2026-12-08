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

import { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';

import { AgentApi, ChatServiceUnavailableError } from './AgentApi';
import type { ParsedEvent } from 'eventsource-parser/stream';
import {
  AgentModelStatus,
  AgentToolDescriptor,
  ChatEvent,
  ChatRequest,
  ChatSession,
  ConversationBranches,
  ConversationSummary,
  ConversationTurn,
  EndSessionRequest,
  EventSchema,
  SearchIndexDescriptor,
} from '@alithya-oss/backstage-plugins-aws-genai-common';

export class AgentApiClient implements AgentApi {
  private readonly discoveryApi: DiscoveryApi;
  private readonly fetchApi: FetchApi;

  public constructor(options: {
    discoveryApi: DiscoveryApi;
    fetchApi: FetchApi;
  }) {
    this.discoveryApi = options.discoveryApi;
    this.fetchApi = options.fetchApi;
  }

  async *chatSync(
    request: ChatRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<ChatEvent> {
    try {
      yield* this.chatStream(request, signal);
    } catch (e: any) {
      // eslint-disable-next-line no-console
      console.error(e.message);

      yield {
        type: 'ErrorEvent',
        message: e.message,
      };
    }
  }

  async *chatStream(
    request: ChatRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<ChatEvent> {
    // Imported lazily: the module body of `eventsource-parser/stream`
    // subclasses `TransformStream` as it evaluates, so a static import would
    // require every consuming app to polyfill that global before it can even
    // render this plugin in a jsdom test.
    const { EventSourceParserStream } = await import(
      'eventsource-parser/stream'
    );

    let stream: ReadableStream<Uint8Array>;
    try {
      stream = await this.fetch('v1/chat', {
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
        body: JSON.stringify(request),
        signal,
      });
    } catch (e: any) {
      if (signal?.aborted) {
        throw e;
      }
      throw new ChatServiceUnavailableError(e.message, { cause: e });
    }

    const reader = stream
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(new EventSourceParserStream())
      .pipeThrough(
        new TransformStream<ParsedEvent, ChatEvent>({
          transform(parsedEvent, controller) {
            const data = JSON.parse(parsedEvent.data);
            controller.enqueue(EventSchema.parse(data));
          },
        }),
      )
      .getReader();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        yield value;
      }
    } catch (e: any) {
      if (signal?.aborted) {
        throw e;
      }
      if (e instanceof SyntaxError || e?.name === 'ZodError') {
        // The service answered, but not with an event this client knows.
        yield { type: 'ErrorEvent', message: e.message };
        return;
      }
      // The connection broke while the reply was streaming.
      throw new ChatServiceUnavailableError(e.message, { cause: e });
    }
  }

  public async getAgentTools(agent: string): Promise<AgentToolDescriptor[]> {
    const body = await this.get<{ tools: AgentToolDescriptor[] }>(
      `v1/agents/${encodeURIComponent(agent)}/tools`,
      false,
    );
    return body?.tools ?? [];
  }

  public async getAgentSuggestions(agent: string): Promise<string[]> {
    const body = await this.get<{ suggestions: string[] }>(
      `v1/agents/${encodeURIComponent(agent)}/suggestions`,
      false,
    );
    return body?.suggestions ?? [];
  }

  public async getSearchIndexes(
    agent: string,
  ): Promise<SearchIndexDescriptor[]> {
    const body = await this.get<{ indexes: SearchIndexDescriptor[] }>(
      `v1/agents/${encodeURIComponent(agent)}/search-indexes`,
      false,
    );
    return body?.indexes ?? [];
  }

  public async getConversations(
    agent: string,
    options?: { limit?: number },
  ): Promise<ConversationSummary[]> {
    const query = options?.limit ? `?limit=${options.limit}` : '';
    const body = await this.get<{ conversations: ConversationSummary[] }>(
      `v1/conversations/${encodeURIComponent(agent)}${query}`,
      false,
    );
    return body?.conversations ?? [];
  }

  public async getConversationTurns(
    agent: string,
    sessionId: string,
  ): Promise<ConversationTurn[] | undefined> {
    const body = await this.get<{ turns: ConversationTurn[] }>(
      `v1/conversations/${encodeURIComponent(agent)}/${encodeURIComponent(
        sessionId,
      )}`,
      true,
    );
    return body?.turns;
  }

  public async getConversationBranches(
    agent: string,
    sessionId: string,
  ): Promise<ConversationBranches | undefined> {
    return this.get<ConversationBranches>(
      `${this.conversationPath(agent, sessionId)}?branches=all`,
      true,
    );
  }
  public async setConversationHead(
    agent: string,
    sessionId: string,
    messageId: string,
  ): Promise<void> {
    await this.send('PUT', `${this.conversationPath(agent, sessionId)}/head`, {
      messageId,
    });
  }
  public async getModelStatus(agent: string): Promise<AgentModelStatus> {
    const body = await this.get<{ model: AgentModelStatus }>(
      `v1/agents/${encodeURIComponent(agent)}/model`,
      false,
    );
    return body!.model;
  }
  public async checkModel(agent: string): Promise<AgentModelStatus> {
    const body = await this.send<{ model: AgentModelStatus }>(
      'POST',
      `v1/agents/${encodeURIComponent(agent)}/model/check`,
    );
    return body!.model;
  }
  public async renameConversation(
    agent: string,
    sessionId: string,
    title: string,
  ): Promise<void> {
    await this.send('PATCH', this.conversationPath(agent, sessionId), {
      title,
    });
  }
  public async setConversationPinned(
    agent: string,
    sessionId: string,
    pinned: boolean,
  ): Promise<void> {
    await this.send('PATCH', this.conversationPath(agent, sessionId), {
      pinned,
    });
  }
  public async deleteConversation(
    agent: string,
    sessionId: string,
  ): Promise<void> {
    await this.send('DELETE', this.conversationPath(agent, sessionId));
  }
  public async getUserSession(
    agent: string,
    sessionId: string,
  ): Promise<ChatSession | undefined> {
    return this.get<ChatSession>(`v1/session/${agent}/${sessionId}`, true);
  }

  public async endSession(request: EndSessionRequest): Promise<void> {
    await this.fetch('v1/endSession', {
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  private conversationPath(agent: string, sessionId: string): string {
    return `v1/conversations/${encodeURIComponent(agent)}/${encodeURIComponent(
      sessionId,
    )}`;
  }
  private async send<T = undefined>(
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    body?: object,
  ): Promise<T | undefined> {
    const baseUrl = await this.getBaseUrl();
    const response = await this.fetchApi.fetch(`${baseUrl}/${path}`, {
      method,
      ...(body && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    if (!response.ok) {
      throw Error(response.statusText);
    }
    const hasBody = response.status !== 204;
    return hasBody ? ((await response.json()) as T) : undefined;
  }
  private async getBaseUrl(): Promise<string> {
    return this.discoveryApi.getBaseUrl('aws-genai');
  }

  private async fetch(path: string, options: {} = {}) {
    const baseUrl = await this.getBaseUrl();
    const response = await this.fetchApi.fetch(`${baseUrl}/${path}`, options);

    if (!response.ok) {
      throw new Error(`Failed to retrieved data from path ${path}`);
    }

    return response.body!;
  }

  private async get<T>(
    path: string,
    handleMissing: boolean,
  ): Promise<T | undefined> {
    const baseUrl = await this.getBaseUrl();

    const response = await this.fetchApi.fetch(`${baseUrl}/${path}`);

    if (!response.ok) {
      if (response.status === 404 && handleMissing) {
        return undefined;
      }

      throw Error(response.statusText);
    }

    return response.json() as Promise<T>;
  }
}
