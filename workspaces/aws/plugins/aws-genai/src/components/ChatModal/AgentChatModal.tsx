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
import { lazy, Suspense, useCallback, useState } from 'react';
import type { ChatContext } from '@alithya-oss/backstage-plugins-aws-genai-common';

const ChatModal = lazy(() =>
  import('./ChatModal').then(m => ({ default: m.ChatModal })),
);
/**
 * Props of {@link AgentChatModal}.
 *
 * @public
 * @deprecated Use the new frontend system instead
 */
export interface AgentChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Where the modal is used; a different surface starts a new conversation. */
  surface: 'search' | 'catalog' | 'entity';
  /** Where the user is; sent to the agent until the user removes it. */
  context?: ChatContext;
  /** The agent to talk to; defaults to `general`. */
  agentName?: string;
}
/**
 * The assistant in a dialog, for apps on the old frontend system. The app
 * decides where to render it and when to open it.
 *
 * @public
 * @deprecated Use the new frontend system instead
 */
export const AgentChatModal = ({
  isOpen,
  onClose,
  surface,
  context,
  agentName = 'general',
}: AgentChatModalProps) => (
  <Suspense fallback={null}>
    <ChatModal
      key={`${surface}:${agentName}:${JSON.stringify(context ?? null)}`}
      isOpen={isOpen}
      onClose={onClose}
      agentName={agentName}
      context={context}
    />
  </Suspense>
);
/**
 * Holds the open state of an {@link AgentChatModal}.
 *
 * @public
 * @deprecated Use the new frontend system instead
 */
export function useAgentChatModal(
  initial: Omit<AgentChatModalProps, 'isOpen' | 'onClose'>,
) {
  const [isOpen, setIsOpen] = useState(false);
  const [request, setRequest] =
    useState<Omit<AgentChatModalProps, 'isOpen' | 'onClose'>>(initial);
  const open = useCallback(
    (next?: Partial<Omit<AgentChatModalProps, 'isOpen' | 'onClose'>>) => {
      setRequest(current => ({ ...current, ...next }));
      setIsOpen(true);
    },
    [],
  );
  const close = useCallback(() => setIsOpen(false), []);
  return {
    open,
    close,
    modal: <AgentChatModal {...request} isOpen={isOpen} onClose={close} />,
  };
}
