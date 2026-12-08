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
import { useState } from 'react';
import { useAuiState } from '@assistant-ui/react';
import { ButtonIcon, Tooltip, TooltipTrigger } from '@backstage/ui';
import { RiCheckLine, RiDownloadLine, RiFileCopyLine } from '@remixicon/react';
import {
  conversationMarkdown,
  downloadMarkdown,
  markdownFileName,
  messageText,
} from './markdownExport';
import { BranchAction, BranchPicker } from './BranchControls';
import styles from './Thread.module.css';

/** An icon button that tells what it does in a tooltip and to assistive tech. */
const ActionButton = ({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: JSX.Element;
  onPress: () => void;
}) => (
  <TooltipTrigger>
    <ButtonIcon
      variant="tertiary"
      size="small"
      aria-label={label}
      icon={icon}
      onPress={onPress}
    />
    <Tooltip>{label}</Tooltip>
  </TooltipTrigger>
);

/**
 * Copy and Download for one completed assistant answer, as raw markdown. Not
 * shown while the answer is still streaming.
 */
export const MessageActions = ({ title }: { title: string }) => {
  const [copied, setCopied] = useState(false);
  const markdown = useAuiState(state =>
    state.message.status?.type === 'running'
      ? ''
      : messageText(state.message as any),
  );
  if (!markdown) return null;
  const copy = async () => {
    try {
      await window.navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The clipboard is not available; the answer stays selectable.
    }
  };
  return (
    <div className={styles.actions}>
      <BranchPicker />
      <ActionButton
        label={copied ? 'Copied' : 'Copy'}
        icon={copied ? <RiCheckLine /> : <RiFileCopyLine />}
        onPress={copy}
      />
      <ActionButton
        label="Download"
        icon={<RiDownloadLine />}
        onPress={() => downloadMarkdown(markdown, markdownFileName(title))}
      />
      <BranchAction kind="reload" />
    </div>
  );
};

/** Header action that saves every user and assistant message as one file. */
export const DownloadConversation = ({ title }: { title: string }) => {
  const messages = useAuiState(state => state.thread.messages);
  const hasAnswer = messages.some(
    m => m.role === 'assistant' && messageText(m as any),
  );
  const isRunning = useAuiState(state => state.thread.isRunning);
  if (!hasAnswer || isRunning) return null;
  return (
    <ActionButton
      label="Download conversation"
      icon={<RiDownloadLine />}
      onPress={() =>
        downloadMarkdown(
          conversationMarkdown(title, messages as any),
          markdownFileName(title),
        )
      }
    />
  );
};
