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
import { ComposerPrimitive, useAui, useAuiState } from '@assistant-ui/react';
import { useCallback, type KeyboardEvent } from 'react';
import { Button, ButtonIcon, Text } from '@backstage/ui';
import {
  RiAddLine,
  RiArrowUpLine,
  RiStopCircleLine,
  RiToolsLine,
} from '@remixicon/react';
import { ToolsPopover, type ComposerToolsProps } from './ComposerToolsPopover';
import styles from './Composer.module.css';
import { ModelSelector } from './ModelSelector';
import type { ModelStatusState } from './useAgentCatalogs';
import { toolKey } from './ToolGroups';
/** What the composer controls besides the text. */
export type ComposerProps = ComposerToolsProps & {
  /** Status of the agent's model, shown in the model selector. */
  model: ModelStatusState;
  agentName: string;
};
/**
 * The prompt composer, docked at the bottom of the conversation card: the
 * input over a bar with the tools ("+" and a chip with the enabled count), the
 * model selector and Send. Enter submits
 * and Shift-Enter inserts a newline, which is the primitive's default submit
 * mode. While a run is in flight the send control is replaced by a stop
 * control. Up in the empty composer edits the last message.
 */
export const Composer = ({ model, agentName, ...toolProps }: ComposerProps) => {
  const isRunning = useAuiState(state => state.thread.isRunning);
  const isEmpty = useAuiState(state => state.composer.isEmpty);
  const editLastMessage = useEditLastMessageOnArrowUp();
  const { tools, disabledTools } = toolProps;
  const enabled = tools.items.filter(
    t => !disabledTools.has(toolKey(t)),
  ).length;
  const chip =
    tools.items.length > 0
      ? `${enabled} of ${tools.items.length} tools`
      : 'Tools';
  return (
    <div className={styles.wrapper}>
      <ComposerPrimitive.Root className={styles.root}>
        {/* BUI has no multiline text field, so the input is the primitive's
            textarea styled with BUI design tokens. */}
        <ComposerPrimitive.Input
          className={styles.input}
          aria-label="Type a message"
          placeholder="Type a message"
          rows={1}
          maxRows={8}
          onKeyDown={editLastMessage}
        />
        <div className={styles.bar}>
          <div className={styles.group}>
            <ToolsPopover
              {...toolProps}
              trigger={
                <ButtonIcon
                  size="small"
                  variant="tertiary"
                  aria-label="Tools and search indexes"
                  icon={<RiAddLine />}
                />
              }
            />
            <ToolsPopover
              {...toolProps}
              trigger={
                <Button
                  size="small"
                  variant="secondary"
                  iconStart={<RiToolsLine />}
                  aria-label={`Tools: ${chip}`}
                >
                  {chip}
                </Button>
              }
            />
          </div>
          <div className={styles.group}>
            <ModelSelector model={model} agentName={agentName} />
            {isRunning ? (
              <ComposerPrimitive.Cancel asChild>
                <ButtonIcon
                  className={`${styles.round} ${styles.stop}`}
                  variant="secondary"
                  aria-label="Stop"
                  icon={<RiStopCircleLine />}
                />
              </ComposerPrimitive.Cancel>
            ) : (
              <ComposerPrimitive.Send asChild>
                <ButtonIcon
                  className={styles.round}
                  variant="primary"
                  aria-label="Send"
                  icon={<RiArrowUpLine />}
                  isDisabled={isEmpty}
                />
              </ComposerPrimitive.Send>
            )}
          </div>
        </div>
      </ComposerPrimitive.Root>
      <Text
        as="p"
        variant="body-small"
        color="secondary"
        className={styles.disclaimer}
      >
        The assistant can make mistakes and acts only through the tools you
        enable. Check important results.
      </Text>
    </div>
  );
};

/**
 * Up in the empty composer opens the edit form of the last user message,
 * when no run is in flight and the message can still start a branch, the
 * same rule that shows its Edit button. Otherwise the key is left alone.
 */
function useEditLastMessageOnArrowUp() {
  const aui = useAui();
  return useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (
        event.key !== 'ArrowUp' ||
        event.defaultPrevented ||
        event.nativeEvent.isComposing ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.currentTarget.value.trim() !== ''
      ) {
        return;
      }
      const thread = aui.thread.getState();
      if (thread.isRunning) {
        return;
      }
      const last = [...thread.messages].reverse().find(m => m.role === 'user');
      const canBranch =
        (last?.metadata?.custom as { canBranch?: boolean } | undefined)
          ?.canBranch !== false;
      if (!last || !canBranch) {
        return;
      }
      event.preventDefault();
      aui.thread.message({ id: last.id }).composer().beginEdit();
    },
    [aui],
  );
}
