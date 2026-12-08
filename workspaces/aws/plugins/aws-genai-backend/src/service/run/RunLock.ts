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
import { ConflictError } from '@backstage/errors';

/**
 * One run at a time per conversation: the checkpoint and the stored turns
 * would interleave otherwise. Held in memory, so it covers one backend
 * instance.
 */
export class RunLock {
  private readonly held = new Set<string>();

  /**
   * Reserves a conversation for one run.
   *
   * @returns the function that frees it again. Calling it more than once is
   * harmless and never frees a later run's reservation.
   * @throws ConflictError when the conversation already has a run in flight.
   */
  acquire(sessionId: string): () => void {
    if (this.held.has(sessionId)) {
      throw new ConflictError(
        `Session ${sessionId} already has a run in flight`,
      );
    }
    this.held.add(sessionId);
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.held.delete(sessionId);
      }
    };
  }
}
