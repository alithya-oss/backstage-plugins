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
import { createApiRef } from '@backstage/core-plugin-api';
import type { ChatContext } from '@alithya-oss/backstage-plugins-aws-genai-common';
/** The page a chat modal is opened from. */
export type ChatModalSurface = 'search' | 'catalog' | 'entity';
/** What opens the chat modal. */
export interface ChatModalOpenRequest {
  surface: ChatModalSurface;
  /** Where the user is; sent to the agent until the user removes it. */
  context?: ChatContext;
  /** Overrides the agent the configuration picks for the surface. */
  agentName?: string;
}
/** Snapshot of the chat modal. */
export interface ChatModalState {
  isOpen: boolean;
  /** The last request; kept while closed so a running chat survives. */
  request?: ChatModalOpenRequest;
  /** Whether the modal's conversation has a run in flight. */
  isRunning: boolean;
}
/** Opens and closes the chat modal that the app mounts once. */
export interface ChatModalApi {
  /**
   * Opens the modal. A request with the same surface, agent and context as the
   * last one reopens its conversation; a different one starts a new one.
   */
  open(request: ChatModalOpenRequest): void;
  close(): void;
  /** Reported by the modal while a run is in flight. */
  setRunning(isRunning: boolean): void;
  getState(): ChatModalState;
  /** Subscribes to state changes; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}
export const chatModalApiRef = createApiRef<ChatModalApi>({
  id: 'plugin.aws-genai-chat-modal.service',
});
/** Identifies the conversation a request belongs to. */
export function chatModalRequestKey(request: ChatModalOpenRequest): string {
  return JSON.stringify([
    request.surface,
    request.agentName ?? null,
    request.context ?? null,
  ]);
}
/** In-memory {@link ChatModalApi}. */
export class DefaultChatModalApi implements ChatModalApi {
  private state: ChatModalState = { isOpen: false, isRunning: false };
  private readonly listeners = new Set<() => void>();
  open = (request: ChatModalOpenRequest): void => {
    const current = this.state.request;
    const same =
      current !== undefined &&
      chatModalRequestKey(current) === chatModalRequestKey(request);
    this.update({
      ...this.state,
      isOpen: true,
      request: same ? current : request,
    });
  };
  close = (): void => {
    if (this.state.isOpen) {
      this.update({ ...this.state, isOpen: false });
    }
  };
  setRunning = (isRunning: boolean): void => {
    if (this.state.isRunning !== isRunning) {
      this.update({ ...this.state, isRunning });
    }
  };
  getState = (): ChatModalState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(next: ChatModalState) {
    this.state = next;
    this.listeners.forEach(listener => listener());
  }
}
