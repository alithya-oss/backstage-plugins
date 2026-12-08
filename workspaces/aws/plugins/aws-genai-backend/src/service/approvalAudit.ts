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
import { AuditorService, LoggerService } from '@backstage/backend-plugin-api';
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';

/**
 * Who and what a tool approval record is about. Tool arguments are not part
 * of it: they are logged at debug level only.
 */
export interface ApprovalAuditContext {
  user: string;
  agent: string;
  sessionId: string;
}
/**
 * Writes the audit trail of tool approvals: to the logger always, and to the
 * auditor service when the backend has one.
 */
export class ApprovalAudit {
  constructor(
    private readonly logger: LoggerService,
    private readonly auditor?: AuditorService,
  ) {}
  /** Records that a run paused for the user's decision. */
  requested(
    context: ApprovalAuditContext,
    request: { approvalId: string; name: string; input: string },
  ) {
    this.logger.info('Tool approval requested', {
      ...context,
      approvalId: request.approvalId,
      tool: request.name,
    });
    this.logger.debug('Tool approval arguments', {
      approvalId: request.approvalId,
      input: request.input,
    });
  }
  /** Records the decision on a request, as it takes effect. */
  async decided(
    context: ApprovalAuditContext,
    decision: {
      approvalId: string;
      action?: string;
      decision: 'approve' | 'reject';
      reason?: string;
    },
  ) {
    this.logger.info('Tool approval decided', {
      ...context,
      ...decision,
    });
    try {
      const event = await this.auditor?.createEvent({
        eventId: 'tool-approval',
        severityLevel: 'medium',
        meta: {
          ...context,
          approvalId: decision.approvalId,
          action: decision.action ?? null,
          decision: decision.decision,
          reason: decision.reason ?? null,
        },
      });
      await event?.success();
    } catch (error) {
      this.logger.warn(`Failed to audit a tool approval decision: ${error}`);
    }
  }
  /** Records that an approved call ran, and how it ended. */
  executed(
    context: ApprovalAuditContext,
    result: { approvalId: string; isError: boolean },
  ) {
    this.logger.info('Tool approval executed', { ...context, ...result });
  }
  /**
   * Passes a run's events through and records the approval requests it makes
   * and the outcome of the calls it was told to run.
   *
   * @param approved - approval id by tool call id of the calls approved to run.
   */
  watch(
    source: ReadableStream<ChatEvent>,
    context: ApprovalAuditContext,
    approved: Map<string, string> = new Map(),
  ): ReadableStream<ChatEvent> {
    return source.pipeThrough(
      new TransformStream<ChatEvent, ChatEvent>({
        transform: (event, controller) => {
          if (event.type === 'ApprovalRequestEvent') {
            this.requested(context, event);
          } else if (event.type === 'ToolResultEvent') {
            const approvalId = approved.get(event.id);
            if (approvalId) {
              this.executed(context, { approvalId, isError: event.isError });
            }
          }
          controller.enqueue(event);
        },
      }),
    );
  }
}
