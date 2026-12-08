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
import { Button, DialogTrigger, Popover, Text } from '@backstage/ui';
import { RiArrowDownSLine } from '@remixicon/react';
import { ModelStatusCard } from './ModelStatusCard';
import type { ModelStatusState } from './useAgentCatalogs';
import styles from './Composer.module.css';

/** Props of {@link ModelSelector}. */
export interface ModelSelectorProps {
  model: ModelStatusState;
  agentName: string;
}

/**
 * The read-only model selector of the composer. It shows the model the agent
 * runs on: the agent comes from the route, so there is nothing to switch. The
 * popover holds the agent, the status and the opt-in connection check.
 */
export const ModelSelector = ({ model, agentName }: ModelSelectorProps) => {
  const modelId = model.status?.modelId;
  return (
    <DialogTrigger>
      <Button
        size="small"
        variant="secondary"
        className={styles.modelButton}
        iconEnd={<RiArrowDownSLine />}
        aria-label={
          modelId ? `Model: ${modelId}. Agent: ${agentName}` : 'Model'
        }
      >
        <span className={styles.modelLabel}>{modelId ?? 'Model'}</span>
      </Button>
      <Popover placement="top end" aria-label="Model status" hideArrow>
        <div className={styles.modelPanel}>
          <div className={styles.agentRow}>
            <Text variant="body-small" color="secondary">
              Agent
            </Text>
            <Text variant="body-small">{agentName}</Text>
          </div>
          <ModelStatusCard model={model} />
        </div>
      </Popover>
    </DialogTrigger>
  );
};
