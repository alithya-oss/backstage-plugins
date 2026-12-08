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

import type { ThreadMessageLike } from '@assistant-ui/react';
import type { ToolApproval } from '@alithya-oss/backstage-plugins-aws-genai-common';
import type {
  AssistantPart,
  AssistantToolInvocation,
  AssistantTurn,
  AssistantTurnStatus,
} from './assistantThreadTypes';

type MessageStatus = NonNullable<ThreadMessageLike['status']>;
type MessageContent = Exclude<ThreadMessageLike['content'], string>;
type ToolCallPart = Extract<MessageContent[number], { type: 'tool-call' }>;
type SourcePart = Extract<MessageContent[number], { type: 'source' }>;

function toMessageStatus(status: AssistantTurnStatus): MessageStatus {
  switch (status.type) {
    case 'running':
      return { type: 'running' };
    case 'complete':
      return { type: 'complete', reason: 'stop' };
    case 'paused':
      return { type: 'requires-action', reason: 'tool-calls' };
    case 'cancelled':
      return { type: 'incomplete', reason: 'cancelled' };
    case 'error':
    default:
      return { type: 'incomplete', reason: 'error', error: status.message };
  }
}

type ApprovalPart = NonNullable<ToolCallPart['approval']>;

/**
 * What the runtime shows of a tool call's approval. An unanswered request
 * past its expiry reads as expired, because the server turns it into a
 * rejection when it is answered late.
 */
function toApprovalPart(
  approval: ToolApproval,
  now: number,
): ApprovalPart | undefined {
  const { id, reason } = approval;
  switch (approval.state) {
    case 'pending':
      return approval.expiresAt && Date.parse(approval.expiresAt) < now
        ? { id, resolution: 'expired' }
        : { id };
    case 'approved':
      return { id, approved: true };
    case 'rejected':
    case 'superseded':
      return { id, approved: false, ...(reason && { reason }) };
    case 'expired':
      return { id, resolution: 'expired' };
    case 'lost':
      return { id, resolution: 'cancelled' };
    default:
      return undefined;
  }
}

/** Key under which a source's own fields travel in the runtime's part. */
export const SOURCE_METADATA_KEY = 'aws-genai';
/**
 * A source as the runtime holds it. A source without an address is a
 * `document`, because the runtime requires an address of a `url` source. The
 * fields the runtime has no place for travel in the provider metadata.
 */
function toSourcePart(
  source: Extract<AssistantPart, { type: 'source' }>,
): SourcePart {
  const providerMetadata = {
    [SOURCE_METADATA_KEY]: {
      kind: source.kind,
      ...(source.entityRef && { entityRef: source.entityRef }),
      ...(source.snippet && { snippet: source.snippet }),
    },
  };
  return source.url
    ? {
        type: 'source',
        sourceType: 'url',
        id: source.id,
        url: source.url,
        title: source.title,
        providerMetadata,
      }
    : {
        type: 'source',
        sourceType: 'document',
        id: source.id,
        title: source.title,
        mediaType: 'text/plain',
        providerMetadata,
      };
}
function parseArgs(input: string): ToolCallPart['args'] {
  try {
    const parsed = JSON.parse(input);
    return parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

/**
 * Converts a turn into the shape the runtime reads.
 *
 * An assistant turn with parts keeps their order: reasoning, text and tool
 * calls as they arrived. A turn without parts, such as one stored before parts
 * existed, is each invocation in start order, then one `text` part. A
 * `tool-call` part omits `result` while the invocation is running, so an
 * outcome fills the same part in place instead of adding a second one.
 */
export function convertMessage(turn: AssistantTurn): ThreadMessageLike {
  const metadata = { custom: { canBranch: turn.canBranch !== false } };
  if (turn.role === 'user') {
    return {
      role: 'user',
      id: turn.id,
      content: [{ type: 'text', text: turn.text }],
      metadata,
    };
  }

  const invocations = new Map(
    (turn.invocations ?? []).map(invocation => [invocation.id, invocation]),
  );
  const toolCall = (invocation: AssistantToolInvocation): ToolCallPart => ({
    type: 'tool-call',
    toolCallId: invocation.id,
    toolName: invocation.name,
    args: parseArgs(invocation.input),
    argsText: invocation.input,
    ...(invocation.output === undefined ? {} : { result: invocation.output }),
    ...(invocation.isError === undefined
      ? {}
      : { isError: invocation.isError }),
    ...(invocation.approval && {
      approval: toApprovalPart(invocation.approval, Date.now()),
    }),
  });

  let content: MessageContent[number][];
  if (turn.parts) {
    content = turn.parts.flatMap((part): MessageContent[number][] => {
      if (part.type === 'tool-call') {
        const invocation = invocations.get(part.id);
        return invocation ? [toolCall(invocation)] : [];
      }
      if (part.type === 'source') {
        return [toSourcePart(part)];
      }
      return part.text ? [{ type: part.type, text: part.text }] : [];
    });
  } else {
    content = [
      ...(turn.invocations ?? []).map(toolCall),
      { type: 'text', text: turn.text },
    ];
  }

  return {
    role: 'assistant',
    id: turn.id,
    content,
    metadata,
    ...(turn.status ? { status: toMessageStatus(turn.status) } : {}),
  };
}
