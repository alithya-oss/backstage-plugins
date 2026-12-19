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

import { randomUUID } from 'node:crypto';
import type { AgentStreamEvent } from '@strands-agents/sdk';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { approvalReasonOf } from '../approval';

function resultText(content: ReadonlyArray<any>): string {
  return content
    .map(block => {
      switch (block?.type) {
        case 'textBlock':
          return typeof block.text === 'string' ? block.text : '';
        case 'jsonBlock':
          return JSON.stringify(block.json ?? null);
        default:
          // Images and documents are not sent to the chat.
          return '';
      }
    })
    .join('');
}

function finishReasonOf(stopReason: string): 'stop' | 'approval' | 'cancelled' {
  switch (stopReason) {
    case 'cancelled':
      return 'cancelled';
    case 'interrupt':
      return 'approval';
    default:
      return 'stop';
  }
}

/**
 * Maps the events of a Strands agent run to chat events, one event at a time.
 *
 * Events are built from an allowlist of fields. Reasoning signatures and
 * redacted reasoning are dropped, and nothing from the run's invocation state
 * is copied into an event.
 *
 * @internal
 */
export class StrandsEventMapper {
  private emittedText = false;
  private callHadText = false;
  private needBreak = false;

  constructor(
    private readonly sessionId: string,
    private readonly messageId: string = randomUUID(),
  ) {}

  /** The first event of every run. */
  start(): ChatEvent {
    return { type: 'ResponseEvent', sessionId: this.sessionId };
  }

  map(event: AgentStreamEvent): ChatEvent[] {
    switch (event.type) {
      case 'modelStreamUpdateEvent': {
        const delta = (event.event as any).delta;
        if (event.event.type !== 'modelContentBlockDeltaEvent' || !delta) {
          return [];
        }
        if (delta.type === 'textDelta' && delta.text) {
          // Two model calls in one answer are separated by a paragraph break,
          // and only when both produced text.
          const token = this.needBreak ? `\n\n${delta.text}` : delta.text;
          this.needBreak = false;
          this.callHadText = true;
          this.emittedText = true;
          return [{ type: 'ChunkEvent', token }];
        }
        if (delta.type === 'reasoningContentDelta' && delta.text) {
          return [{ type: 'ReasoningEvent', token: delta.text }];
        }
        return [];
      }
      case 'afterModelCallEvent':
        if (this.callHadText && this.emittedText) {
          this.needBreak = true;
        }
        this.callHadText = false;
        return [];
      case 'contentBlockEvent': {
        const block: any = event.contentBlock;
        if (block?.type !== 'toolUseBlock') {
          return [];
        }
        return [
          {
            type: 'ToolEvent',
            id: block.toolUseId,
            name: block.name,
            input: JSON.stringify(block.input ?? {}),
          },
        ];
      }
      case 'toolResultEvent':
        return [
          {
            type: 'ToolResultEvent',
            id: event.result.toolUseId,
            output: resultText(event.result.content),
            isError: event.result.status === 'error',
          },
        ];
      case 'interruptEvent': {
        const { id } = event.interrupt;
        const reason = approvalReasonOf(event.interrupt);
        if (!reason) {
          return [];
        }
        return [
          {
            type: 'ApprovalRequestEvent',
            approvalId: id,
            toolCallId: reason.toolCallId,
            name: reason.name,
            input: JSON.stringify(reason.input ?? {}),
            expiresAt: reason.expiresAt,
          },
        ];
      }
      case 'agentResultEvent':
        return [
          {
            type: 'DoneEvent',
            finishReason: finishReasonOf(event.result.stopReason),
            messageId: this.messageId,
          },
        ];
      default:
        return [];
    }
  }
}
