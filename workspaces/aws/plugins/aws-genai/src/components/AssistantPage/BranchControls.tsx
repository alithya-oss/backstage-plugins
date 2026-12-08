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
  ActionBarPrimitive,
  BranchPickerPrimitive,
  ComposerPrimitive,
  useAuiState,
} from '@assistant-ui/react';
import {
  Button,
  ButtonIcon,
  Text,
  Tooltip,
  TooltipTrigger,
} from '@backstage/ui';
import {
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiPencilLine,
  RiRefreshLine,
} from '@remixicon/react';
import { useEffect, useRef } from 'react';
import styles from './Thread.module.css';

/** Whether the backend can still start a branch at this message. */
const useCanBranch = () =>
  useAuiState(
    state =>
      (state.message.metadata?.custom as { canBranch?: boolean } | undefined)
        ?.canBranch !== false,
  );

/** "‹ 2 / 3 ›" between the versions of a message, once it has several. */
export const BranchPicker = () => (
  <BranchPickerPrimitive.Root hideWhenSingleBranch className={styles.branches}>
    <BranchPickerPrimitive.Previous asChild>
      <ButtonIcon
        variant="tertiary"
        size="small"
        aria-label="Previous version"
        icon={<RiArrowLeftSLine />}
      />
    </BranchPickerPrimitive.Previous>
    <Text variant="body-small" color="secondary">
      <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
    </Text>
    <BranchPickerPrimitive.Next asChild>
      <ButtonIcon
        variant="tertiary"
        size="small"
        aria-label="Next version"
        icon={<RiArrowRightSLine />}
      />
    </BranchPickerPrimitive.Next>
  </BranchPickerPrimitive.Root>
);

/**
 * Edit on a user message, or Regenerate on an answer, each starting a new
 * version next to the current one. Hidden where the backend can no longer
 * start a branch.
 */
export const BranchAction = ({ kind }: { kind: 'edit' | 'reload' }) => {
  const canBranch = useCanBranch();
  if (!canBranch) {
    return null;
  }
  const Primitive =
    kind === 'edit' ? ActionBarPrimitive.Edit : ActionBarPrimitive.Reload;
  const label = kind === 'edit' ? 'Edit' : 'Regenerate';
  return (
    <TooltipTrigger>
      <Primitive asChild>
        <ButtonIcon
          variant="tertiary"
          size="small"
          aria-label={label}
          icon={kind === 'edit' ? <RiPencilLine /> : <RiRefreshLine />}
        />
      </Primitive>
      <Tooltip>{label}</Tooltip>
    </TooltipTrigger>
  );
};

/**
 * Edits a user message in place; sending it starts a new version. The field
 * takes the focus when the form opens, which only follows the user asking to
 * edit.
 */
export const EditComposer = () => {
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  return (
    <ComposerPrimitive.Root className={styles.editComposer}>
      <ComposerPrimitive.Input
        ref={input}
        className={styles.editInput}
        aria-label="Edit message"
      />
      <div className={styles.editActions}>
        <ComposerPrimitive.Cancel asChild>
          <Button variant="secondary" size="small">
            Cancel
          </Button>
        </ComposerPrimitive.Cancel>
        <ComposerPrimitive.Send asChild>
          <Button
            variant="primary"
            size="small"
            aria-label="Send edited message"
          >
            Send
          </Button>
        </ComposerPrimitive.Send>
      </div>
    </ComposerPrimitive.Root>
  );
};
