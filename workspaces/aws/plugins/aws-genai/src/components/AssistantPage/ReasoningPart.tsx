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
import {
  useAuiState,
  type ReasoningMessagePartComponent,
} from '@assistant-ui/react';
import { Accordion, AccordionPanel, AccordionTrigger } from '@backstage/ui';
import styles from './ReasoningPart.module.css';

/**
 * The model's reasoning, above the answer it led to. Open while the model
 * thinks, closed once the answer text starts, and the user can open or close
 * it at any time. Empty reasoning renders nothing.
 */
export const ReasoningPart: ReasoningMessagePartComponent = ({ text }) => {
  const [expanded, setExpanded] = useState<boolean | undefined>(undefined);
  const answering = useAuiState(
    state =>
      state.message.status?.type !== 'running' ||
      state.message.content.some(
        part => part.type === 'text' && Boolean(part.text),
      ),
  );
  if (!text.trim()) {
    return null;
  }
  return (
    <Accordion
      className={styles.reasoning}
      isExpanded={expanded ?? !answering}
      onExpandedChange={setExpanded}
    >
      <AccordionTrigger title={answering ? 'Thoughts' : 'Thinking…'} />
      <AccordionPanel>
        <div className={styles.text}>{text}</div>
      </AccordionPanel>
    </Accordion>
  );
};
