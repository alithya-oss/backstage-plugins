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
import { ThreadPrimitive, useAuiState } from '@assistant-ui/react';
import styles from './ChatModal.module.css';
/** Prompts that start the conversation with one click, until it has begun. */
export const StarterPrompts = ({ prompts }: { prompts: string[] }) => {
  const isEmpty = useAuiState(state => state.thread.isEmpty);
  if (!isEmpty) {
    return null;
  }
  return (
    <div className={styles.starters}>
      {prompts.map(prompt => (
        <ThreadPrimitive.Suggestion
          key={prompt}
          prompt={prompt}
          send
          className={styles.starter}
        >
          {prompt}
        </ThreadPrimitive.Suggestion>
      ))}
    </div>
  );
};
