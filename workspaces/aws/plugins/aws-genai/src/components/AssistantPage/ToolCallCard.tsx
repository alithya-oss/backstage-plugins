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

import { createContext, useContext, useState } from 'react';
import type { ToolCallMessagePartComponent } from '@assistant-ui/react';
import {
  Accordion,
  AccordionPanel,
  AccordionTrigger,
  Button,
  ButtonIcon,
  Text,
} from '@backstage/ui';
import {
  RiCheckLine,
  RiCloseLine,
  RiErrorWarningLine,
  RiFileCopyLine,
  RiLoader4Line,
  RiTimeLine,
} from '@remixicon/react';
import { MarkdownContent } from '../MarkdownContent';
import styles from './ToolCallCard.module.css';

function toText(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

/** Pretty prints JSON when the text is JSON, and leaves other text as is. */
function format(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

/**
 * Display titles of the agent's tools, by action name and by action id, as
 * the tool catalogue advertises them. A tool missing from it shows its name.
 */
export const ToolTitlesContext = createContext<ReadonlyMap<string, string>>(
  new Map(),
);

const CodeBlock = ({ text }: { text: string }) => (
  <MarkdownContent content={`~~~\n${text}\n~~~`} />
);

/**
 * The one component rendering every tool invocation, wired in the
 * `tools.Fallback` slot of `MessagePrimitive.Parts`. The set of tools is an
 * adopter's configuration, so nothing here knows a tool by name: its display
 * title is always visible, with Running, Failed or Done, the arguments and the outcome are collapsed and expand
 * independently, the outcome can be copied, and a failure is told apart from a
 * success.
 *
 * A call that needs the user's approval shows Approve and Deny with its
 * arguments open, so the user sees what they would allow. Once answered it
 * shows Approved or Denied, and a request that ran out, or whose run is gone,
 * says so and offers nothing.
 */
export const ToolCallCard: ToolCallMessagePartComponent = ({
  toolName,
  argsText,
  result,
  isError,
  approval,
  respondToApproval,
}) => {
  const [copied, setCopied] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [answerFailed, setAnswerFailed] = useState(false);
  const title = useContext(ToolTitlesContext).get(toolName) ?? toolName;
  const hasResult = result !== undefined;
  let status: 'running' | 'failed' | 'done' = 'done';
  if (!hasResult) {
    status = 'running';
  } else if (isError) {
    status = 'failed';
  }
  const outcome = hasResult ? format(toText(result)) : undefined;
  let gate: 'awaiting' | 'denied' | 'expired' | 'lost' | undefined;
  if (approval?.resolution === 'expired') {
    gate = 'expired';
  } else if (approval?.resolution === 'cancelled') {
    gate = 'lost';
  } else if (approval?.approved === false) {
    gate = 'denied';
  } else if (approval && approval.approved === undefined) {
    gate = 'awaiting';
  }
  const answer = async (approved: boolean) => {
    setAnswering(true);
    setAnswerFailed(false);
    try {
      await respondToApproval({ approved });
    } catch {
      setAnswerFailed(true);
    } finally {
      setAnswering(false);
    }
  };

  const copy = async () => {
    if (outcome === undefined) {
      return;
    }
    await window.navigator.clipboard.writeText(outcome);
    setCopied(true);
  };

  return (
    <div className={styles.card} data-status={gate ? 'gated' : status}>
      <div className={styles.header}>
        <Text weight="bold" className={styles.name} title={toolName}>
          {title}
        </Text>
        {gate === 'awaiting' && (
          <Text
            variant="body-small"
            color="secondary"
            className={styles.status}
          >
            <RiTimeLine aria-hidden size={16} /> Awaiting approval
          </Text>
        )}
        {gate === 'denied' && (
          <Text
            variant="body-small"
            color="secondary"
            className={styles.status}
          >
            <RiCloseLine aria-hidden size={16} /> Denied
          </Text>
        )}
        {gate === 'expired' && (
          <Text
            variant="body-small"
            color="secondary"
            className={styles.status}
          >
            <RiTimeLine aria-hidden size={16} /> Expired
          </Text>
        )}
        {gate === 'lost' && (
          <Text
            variant="body-small"
            color="secondary"
            className={styles.status}
          >
            <RiErrorWarningLine aria-hidden size={16} /> Can no longer be
            approved
          </Text>
        )}
        {!gate && status === 'running' && (
          <Text
            variant="body-small"
            color="secondary"
            className={styles.status}
          >
            <RiLoader4Line aria-hidden size={16} /> Running
          </Text>
        )}
        {!gate && status === 'failed' && (
          <Text variant="body-small" className={styles.status}>
            <RiErrorWarningLine aria-hidden size={16} /> Failed
          </Text>
        )}
        {!gate && status === 'done' && (
          <Text
            variant="body-small"
            color="secondary"
            className={styles.status}
          >
            <RiCheckLine aria-hidden size={16} /> Done
          </Text>
        )}
      </div>
      <Accordion isExpanded={gate === 'awaiting' ? true : undefined}>
        <AccordionTrigger title="Arguments" />
        <AccordionPanel>
          <CodeBlock text={format(argsText ?? '{}')} />
        </AccordionPanel>
      </Accordion>
      {gate === 'awaiting' && (
        <div className={styles.actions}>
          <Button
            variant="primary"
            size="small"
            isDisabled={answering}
            onPress={() => answer(true)}
          >
            Approve
          </Button>
          <Button
            variant="secondary"
            size="small"
            isDisabled={answering}
            onPress={() => answer(false)}
          >
            Deny
          </Button>
          {answerFailed && (
            <Text variant="body-small" role="alert">
              The answer could not be sent. Try again.
            </Text>
          )}
        </div>
      )}
      {outcome !== undefined && (
        <Accordion>
          <AccordionTrigger title={status === 'failed' ? 'Error' : 'Result'} />
          <AccordionPanel>
            <div className={styles.copy}>
              <ButtonIcon
                variant="tertiary"
                size="small"
                aria-label={copied ? 'Copied' : 'Copy result'}
                icon={copied ? <RiCheckLine /> : <RiFileCopyLine />}
                onPress={copy}
              />
            </div>
            <CodeBlock text={outcome} />
          </AccordionPanel>
        </Accordion>
      )}
    </div>
  );
};
