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

import { ComposerPrimitive, useAuiState } from '@assistant-ui/react';
import { Button, ButtonIcon } from '@backstage/ui';
import { RiSendPlane2Line } from '@remixicon/react';
import styles from './Composer.module.css';

/**
 * The prompt composer. Enter submits and Shift-Enter inserts a newline, which
 * is the primitive's default submit mode. While a run is in flight the send
 * control is replaced by a cancel control.
 */
export const Composer = () => {
  const isRunning = useAuiState(state => state.thread.isRunning);
  const isEmpty = useAuiState(state => state.composer.isEmpty);

  return (
    <ComposerPrimitive.Root className={styles.root}>
      {/* BUI has no multiline text field, so the input is the primitive's
          textarea styled with BUI design tokens. */}
      <ComposerPrimitive.Input
        className={styles.input}
        aria-label="Type a message"
        placeholder="Type a message"
        rows={1}
        maxRows={8}
      />
      <div className={styles.actions}>
        {isRunning ? (
          <ComposerPrimitive.Cancel asChild>
            <Button variant="secondary" destructive>
              Cancel
            </Button>
          </ComposerPrimitive.Cancel>
        ) : (
          <ComposerPrimitive.Send asChild>
            <ButtonIcon
              variant="primary"
              aria-label="Send"
              icon={<RiSendPlane2Line />}
              isDisabled={isEmpty}
            />
          </ComposerPrimitive.Send>
        )}
      </div>
    </ComposerPrimitive.Root>
  );
};
