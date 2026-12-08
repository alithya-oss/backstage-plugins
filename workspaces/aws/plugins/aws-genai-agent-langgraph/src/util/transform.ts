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
import { ChatEvent } from '@alithya-oss/backstage-plugins-aws-genai-common';
import { StreamEvent } from '@langchain/core/tracers/log_stream';
import { AIMessageChunk } from '@langchain/core/messages';

/**
 * The reasoning and the answer text one model chunk carries.
 *
 * @internal
 */
export interface ExtractedBlocks {
  reasoning: string;
  text: string;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Reads reasoning and answer text out of a model chunk, whatever the provider
 * shaped it as, so the rest of the transform does not branch by provider.
 *
 * Signatures and redacted reasoning are dropped on purpose: they must stay on
 * the server and never reach a client or the stored history.
 */
export function extractBlocks(chunk: AIMessageChunk): ExtractedBlocks {
  let reasoning = '';
  let text = '';
  const content: unknown = chunk.content;
  if (typeof content === 'string') {
    text = content;
  } else if (Array.isArray(content)) {
    for (const raw of content) {
      const block = (raw ?? {}) as Record<string, any>;
      switch (block.type) {
        case 'text':
          text += asString(block.text);
          break;
        // LangChain standard block (Bedrock Converse), and OpenAI Responses
        // when it carries a summary list.
        case 'reasoning':
          reasoning += asString(block.reasoning);
          if (Array.isArray(block.summary)) {
            reasoning += block.summary
              .map((part: any) => asString(part?.text))
              .join('');
          }
          break;
        // Anthropic style.
        case 'thinking':
          reasoning += asString(block.thinking);
          break;
        // Bedrock Converse native shape.
        case 'reasoning_content':
          reasoning += asString(block.reasoningText?.text);
          break;
        default:
          break;
      }
    }
  }
  // OpenAI compatible servers and Ollama put reasoning outside the content.
  if (!reasoning) {
    reasoning = asString(chunk.additional_kwargs?.reasoning_content);
  }
  return { reasoning, text };
}

/**
 * Whether a tool error is the interrupt of a tool waiting for approval. The
 * run reports an error as its stack text, which for an interrupt names
 * `GraphInterrupt` and holds the JSON of the interrupts it raised.
 */
function isApprovalInterrupt(error: unknown): boolean {
  if ((error as { name?: string } | undefined)?.name === 'GraphInterrupt') {
    return true;
  }
  return (
    typeof error === 'string' &&
    /(^|\n)GraphInterrupt: \[/.test(error) &&
    /"kind": ?"approval"/.test(error)
  );
}
function outputText(output: unknown): string {
  const content = (output as { content?: unknown } | undefined)?.content;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map(block =>
        block?.type === 'text' ? asString(block.text) : JSON.stringify(block),
      )
      .join('');
  }
  if (typeof output === 'string') {
    return output;
  }
  return content === undefined ? '' : JSON.stringify(content);
}

/**
 * A tool call a run is paused on, as the agent reads it from the checkpoint.
 *
 * @internal
 */
export interface PausedCall {
  approvalId: string;
  toolCallId: string;
  name: string;
  input: string;
  expiresAt: string;
}
/**
 * @internal
 */
export interface TransformOptions {
  /**
   * Tool calls a resumed run continues. Their `ToolEvent` went out with the run
   * that paused, so only their result is reported again.
   */
  resumed?: PausedCall[];
  /**
   * Read once the run's events ended: the calls it is paused on, if any. A
   * paused run ends with approval requests and a `DoneEvent` of `approval`.
   */
  getPaused?: () => Promise<PausedCall[]>;
}
interface PendingCall {
  id: string;
  name: string;
  input: string;
  started: boolean;
  resolved: boolean;
}

/**
 * Maps the events of a LangGraph run to chat events.
 *
 * Events are built from an allowlist of fields. Nothing from the run's
 * configuration, which holds the caller's credentials, is ever copied into an
 * event.
 */
export class ResponseTransformStream extends TransformStream<
  StreamEvent,
  ChatEvent
> {
  private readonly calls: PendingCall[] = [];
  private readonly runs = new Map<string, PendingCall>();
  private emittedText = false;
  private callHadText = false;
  private needBreak = false;
  private callCount = 0;

  constructor(
    sessionId: string,
    private readonly messageId: string = randomUUID(),
    private readonly options: TransformOptions = {},
  ) {
    super({
      start: controller => {
        controller.enqueue({
          type: 'ResponseEvent',
          sessionId,
        });
      },
      transform: (chunk, controller) => this.transform(chunk, controller),
      flush: controller => this.flush(controller),
    });
    for (const call of options.resumed ?? []) {
      this.calls.push({
        id: call.toolCallId,
        name: call.name,
        input: call.input,
        started: false,
        resolved: false,
      });
    }
  }

  transform(
    chunk: StreamEvent,
    controller: TransformStreamDefaultController<ChatEvent>,
  ) {
    const event = chunk.event;
    const data = chunk.data;

    if (event === 'on_chat_model_stream') {
      const { reasoning, text } = extractBlocks(data.chunk as AIMessageChunk);
      if (reasoning) {
        controller.enqueue({ type: 'ReasoningEvent', token: reasoning });
      }
      if (text) {
        // Two model calls in one answer are separated by a paragraph break,
        // and only when both produced text.
        const token = this.needBreak ? `\n\n${text}` : text;
        this.needBreak = false;
        this.callHadText = true;
        this.emittedText = true;
        controller.enqueue({ type: 'ChunkEvent', token });
      }
    } else if (event === 'on_chat_model_end') {
      if (this.callHadText && this.emittedText) {
        this.needBreak = true;
      }
      this.callHadText = false;
      const toolCalls = (data.output as AIMessageChunk | undefined)?.tool_calls;
      for (const call of toolCalls ?? []) {
        this.callCount += 1;
        const pending: PendingCall = {
          id: call.id ?? `call-${this.callCount}`,
          name: call.name,
          input: JSON.stringify(call.args ?? {}),
          started: false,
          resolved: false,
        };
        this.calls.push(pending);
        controller.enqueue({
          type: 'ToolEvent',
          id: pending.id,
          name: pending.name,
          input: pending.input,
        });
      }
    } else if (event === 'on_tool_start') {
      const input = JSON.stringify(data.input ?? {});
      const call =
        this.calls.find(
          c => !c.started && c.name === chunk.name && c.input === input,
        ) ?? this.calls.find(c => !c.started && c.name === chunk.name);
      if (call) {
        call.started = true;
        this.runs.set(chunk.run_id, call);
      }
    } else if (event === 'on_tool_end') {
      const toolMessage = data.output as
        | { tool_call_id?: string; status?: string }
        | undefined;
      const call = this.resolveCall(chunk.run_id, toolMessage?.tool_call_id);
      if (call) {
        controller.enqueue({
          type: 'ToolResultEvent',
          id: call.id,
          output: outputText(data.output),
          isError: toolMessage?.status === 'error',
        });
      }
    } else if (event === 'on_tool_error') {
      // A tool that waits for approval stops the run by throwing. Nothing
      // failed, and its result comes with the resumed run.
      if (isApprovalInterrupt(data.error)) {
        return;
      }
      const call = this.resolveCall(chunk.run_id, undefined);
      if (call) {
        controller.enqueue({
          type: 'ToolResultEvent',
          id: call.id,
          output:
            (data.error as unknown) instanceof Error
              ? (data.error as unknown as Error).message
              : String(data.error ?? 'Tool failed'),
          isError: true,
        });
      }
    }
  }

  private resolveCall(runId: string, toolCallId: string | undefined) {
    const call =
      (toolCallId && this.calls.find(c => c.id === toolCallId)) ||
      this.runs.get(runId) ||
      this.calls.find(c => !c.resolved);
    if (!call || call.resolved) {
      return undefined;
    }
    call.resolved = true;
    return call;
  }

  async flush(controller: TransformStreamDefaultController<ChatEvent>) {
    let paused: PausedCall[] = [];
    try {
      paused = (await this.options.getPaused?.()) ?? [];
    } catch {
      // A checkpoint that cannot be read leaves the run ended, not paused.
    }
    if (paused.length > 0) {
      for (const call of paused) {
        controller.enqueue({
          type: 'ApprovalRequestEvent',
          approvalId: call.approvalId,
          toolCallId: call.toolCallId,
          name: call.name,
          input: call.input,
          expiresAt: call.expiresAt,
        });
      }
      controller.enqueue({
        type: 'DoneEvent',
        finishReason: 'approval',
        messageId: this.messageId,
      });
      controller.terminate();
      return;
    }
    controller.enqueue({
      type: 'DoneEvent',
      finishReason: 'stop',
      messageId: this.messageId,
    });
    controller.terminate();
  }
}
