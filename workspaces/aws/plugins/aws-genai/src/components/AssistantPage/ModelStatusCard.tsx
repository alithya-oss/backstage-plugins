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
import { Badge, Button, Text } from '@backstage/ui';
import type { ModelStatusState } from './useAgentCatalogs';
import styles from './panels.module.css';

/** Display label of each model status. */
export const MODEL_STATUS_LABEL: Record<string, string> = {
  configured: 'Configured',
  connected: 'Connected',
  unreachable: 'Unreachable',
  unknown: 'Unknown',
};
/**
 * The model the agent runs on. It shows what the configuration says; the
 * connection is probed only when the user presses the button.
 */
export const ModelStatusCard = ({ model }: { model: ModelStatusState }) => {
  const { status } = model;
  if (model.isLoading && !status) {
    return (
      <Text as="p" variant="body-small" color="secondary" role="status">
        Loading model…
      </Text>
    );
  }
  if (model.error || !status) {
    return (
      <div className={styles.notice} role="alert">
        <Text as="p" variant="body-small">
          The model status is unavailable.
        </Text>
        <Button size="small" variant="secondary" onPress={model.retry}>
          Retry model status
        </Button>
      </div>
    );
  }
  const rows: Array<[string, string | undefined]> = [
    ['Provider', status.provider],
    ['Model', status.modelId],
    ['Region', status.region],
    ['Base URL', status.baseUrl],
  ];
  return (
    <div className={styles.card}>
      <Badge>{MODEL_STATUS_LABEL[status.status] ?? status.status}</Badge>
      <dl className={styles.facts}>
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className={styles.fact}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {status.message && (
        <Text as="p" variant="body-small" color="secondary">
          {status.message}
        </Text>
      )}
      {status.checkedAt && (
        <Text as="p" variant="body-small" color="secondary">
          Checked {new Date(status.checkedAt).toLocaleTimeString()}
        </Text>
      )}
      {model.checkError && (
        <Text as="p" variant="body-small" role="alert">
          The connection check failed.
        </Text>
      )}
      <Button
        size="small"
        variant="secondary"
        isDisabled={model.isChecking}
        onPress={model.check}
      >
        {model.isChecking ? 'Checking…' : 'Check connection'}
      </Button>
    </div>
  );
};
