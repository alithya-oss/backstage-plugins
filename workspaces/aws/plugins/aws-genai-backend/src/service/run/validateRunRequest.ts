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
import { InputError } from '@backstage/errors';
import type { ChatApprovalDecision } from '@alithya-oss/backstage-plugins-aws-genai-common';

/** The parts of a run request that decide whether it can apply at all. */
export interface RunRequestShape {
  sessionId?: string;
  resume?: ChatApprovalDecision[];
  parentMessageId?: string | null;
  regenerate?: boolean;
  messageIds?: { user?: string; assistant?: string };
  principalType: string;
}

/**
 * Refuses a run request that cannot apply to the conversation it names,
 * before any session is read or reserved.
 *
 * @returns whether the request starts a branch: it names a parent message,
 * the start of the conversation included, or asks for a regeneration.
 */
export function validateRunRequest(request: RunRequestShape): {
  branching: boolean;
} {
  const { sessionId, resume, parentMessageId, regenerate, messageIds } =
    request;
  const branching = parentMessageId !== undefined || regenerate === true;
  if (resume && !sessionId) {
    throw new InputError('Approvals can only be given on a conversation');
  }
  if (resume && (branching || messageIds)) {
    throw new InputError('Approvals cannot start a branch');
  }
  if (!sessionId && (typeof parentMessageId === 'string' || regenerate)) {
    throw new InputError('A branch can only start on a conversation');
  }
  if (branching && request.principalType !== 'user') {
    throw new InputError('Only a signed-in user can start a branch');
  }
  return { branching };
}
