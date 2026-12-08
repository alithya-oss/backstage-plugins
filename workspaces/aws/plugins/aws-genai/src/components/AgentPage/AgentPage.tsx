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

import { configApiRef, useApi, useRouteRef } from '@backstage/core-plugin-api';
import { Alert, Card, CardBody, Link, Skeleton } from '@backstage/ui';
import { useParams } from 'react-router-dom';
import { ChatHistoryComponent } from '../ChatHistoryComponent';
import { ChatInputComponent } from '../ChatInputComponent';
import { useChatSession } from '../../hooks';
import { assistantRouteRef } from '../../routes';
import styles from './AgentPage.module.css';

/**
 * The Assistant page's path function, or undefined when the app does not mount
 * the page: `useRouteRef` throws for an unmounted route.
 */
function useAssistantLink() {
  try {
    return useRouteRef(assistantRouteRef);
  } catch {
    return undefined;
  }
}
/**
 * Says the page is deprecated, with a link to the Assistant page of the same
 * agent when the app mounts it.
 */
const DeprecationNotice = ({ agentName }: { agentName: string }) => {
  const assistantLink = useAssistantLink();
  const path = assistantLink?.({ agentName });
  return (
    <Alert
      className={styles.deprecation}
      status="warning"
      icon
      title="This chat page is deprecated"
      description={
        <>
          It will be removed in a future release. The Assistant page adds
          conversation history, tool approval, sources and message editing.{' '}
          {path && <Link href={path}>Open the Assistant page</Link>}
        </>
      }
    />
  );
};
/**
 * The chat body, shared by the new frontend system page and the deprecated old
 * frontend system page. It deliberately renders no page shell of its own: in
 * the new frontend system the framework provides the page header.
 */
export const AgentPageContent = () => {
  const config = useApi(configApiRef);
  const showInformation =
    config.getOptionalBoolean('genai.chat.showInformation') ?? false;

  const params = useParams() as { agentName: string };
  const agentName = params.agentName;

  if (!agentName) {
    throw new Error('agent name is not defined');
  }

  const {
    messages,
    isInitializing,
    isLoading,
    onUserMessage,
    onClear,
    onCancel,
  } = useChatSession({
    agentName,
  });

  if (isInitializing) {
    return (
      <div className={styles.initializing}>
        <Skeleton height={24} />
        <Skeleton height={24} width="60%" />
      </div>
    );
  }

  return (
    <div className={styles.body}>
      <DeprecationNotice agentName={agentName} />
      <ChatHistoryComponent
        messages={messages}
        className={styles.history}
        isStreaming={isLoading}
        showInformation={showInformation}
      />
      <div className={styles.inputContainer}>
        <Card>
          <CardBody>
            <ChatInputComponent
              onMessage={onUserMessage}
              disabled={isLoading}
              onClear={onClear}
              onCancel={onCancel}
            />
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
