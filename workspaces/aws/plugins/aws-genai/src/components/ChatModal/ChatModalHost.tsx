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
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  alertApiRef,
  configApiRef,
  useApi,
  type AlertApi,
} from '@backstage/core-plugin-api';
import { Button } from '@backstage/ui';
import { RiLoader4Line, RiSparklingLine } from '@remixicon/react';
import { useLocation } from 'react-router-dom';
import { chatModalApiRef, chatModalRequestKey } from '../../api';
import { contextFromLocation, surfaceForPath } from './surfaces';
import styles from './ChatModal.module.css';

const DEFAULT_AGENT = 'general';
const ChatModal = lazy(() =>
  import('./ChatModal').then(m => ({ default: m.ChatModal })),
);
/** Tells the user when the modal's code could not be loaded. */
class LoadFailureBoundary extends Component<
  { alertApi: AlertApi; children: ReactNode },
  { failed: boolean }
> {
  static getDerivedStateFromError() {
    return { failed: true };
  }
  state = { failed: false };
  componentDidCatch(error: Error) {
    this.props.alertApi.post({
      message: `The assistant could not be loaded: ${error.message}`,
      severity: 'error',
    });
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
let warnedBlankAgent = false;
function agentSetting(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!value.trim()) {
    if (!warnedBlankAgent) {
      warnedBlankAgent = true;
      // eslint-disable-next-line no-console
      console.warn(
        `genai.chatModal agent is blank; using the "${DEFAULT_AGENT}" agent.`,
      );
    }
    return undefined;
  }
  return value.trim();
}
/**
 * Mounted once by the app. Shows the trigger on the configured routes and the
 * chat modal that it and {@link ChatModalApi} open; mounts nothing when
 * `genai.chatModal.enabled` is false.
 */
export const ChatModalHost = () => {
  const config = useApi(configApiRef);
  const alertApi = useApi(alertApiRef);
  const api = useApi(chatModalApiRef);
  const state = useSyncExternalStore(api.subscribe, api.getState);
  const location = useLocation();
  const enabled = config.getOptionalBoolean('genai.chatModal.enabled') ?? true;
  const routes = config.getOptionalStringArray('genai.chatModal.routes');
  const surface = surfaceForPath(location.pathname, routes);
  // The conversation outlives the modal's visibility, but not a disabled host.
  const { request } = state;
  const agentName = request
    ? request.agentName ??
      agentSetting(
        config.getOptionalString(
          `genai.chatModal.surfaces.${request.surface}.agent`,
        ),
      ) ??
      agentSetting(config.getOptionalString('genai.chatModal.agent')) ??
      DEFAULT_AGENT
    : DEFAULT_AGENT;
  useEffect(() => {
    if (!enabled && state.isOpen) {
      api.close();
    }
  }, [enabled, state.isOpen, api]);
  if (!enabled) {
    return null;
  }
  return (
    <>
      {surface && (
        <Button
          className={styles.trigger}
          variant="primary"
          aria-label="Ask the assistant"
          iconStart={state.isRunning ? <RiLoader4Line /> : <RiSparklingLine />}
          onPress={() =>
            api.open({
              surface,
              context: contextFromLocation(surface, location),
            })
          }
        >
          Ask
        </Button>
      )}
      {request && (
        <LoadFailureBoundary alertApi={alertApi}>
          <Suspense fallback={null}>
            <ChatModal
              key={`${agentName}:${chatModalRequestKey(request)}`}
              isOpen={state.isOpen}
              onClose={api.close}
              agentName={agentName}
              context={request.context}
              onRunningChange={api.setRunning}
            />
          </Suspense>
        </LoadFailureBoundary>
      )}
    </>
  );
};
