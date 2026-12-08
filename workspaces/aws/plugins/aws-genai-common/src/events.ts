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

import { z } from 'zod';

/**
 * Events a chat run streams.
 *
 * This is a strict discriminated union: a client throws on a `type` it does not
 * know. `ToolResultEvent`, the `id` on `ToolEvent`, `ReasoningEvent`,
 * `ApprovalRequestEvent`, `SourceEvent`, `SuggestionsEvent` and `DoneEvent` are therefore emitted only to a request that opted into them
 * through `features` (or `toolResults`) on its `ChatRequest`. Every other
 * request sees the four shapes that predate them, unchanged.
 *
 * @public
 */
export const EventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('ChunkEvent'),
    token: z.string(),
  }),
  z.object({
    type: z.literal('ResponseEvent'),
    sessionId: z.string(),
  }),
  z.object({
    type: z.literal('ToolEvent'),
    name: z.string(),
    input: z.string(),
    /**
     * Identifies the invocation, so its `ToolResultEvent` fills the invocation
     * already shown rather than showing it twice. Absent unless the request
     * opted into tool results.
     */
    id: z.string().optional(),
  }),
  z.object({
    type: z.literal('ToolResultEvent'),
    /** Identifier of the `ToolEvent` this outcome belongs to. */
    id: z.string(),
    output: z.string(),
    isError: z.boolean(),
  }),
  z.object({
    type: z.literal('ReasoningEvent'),
    /** A fragment of the model's reasoning text. */
    token: z.string(),
    id: z.string().optional(),
  }),
  z.object({
    type: z.literal('ApprovalRequestEvent'),
    /** Identifies this request. The resuming request answers it by this id. */
    approvalId: z.string(),
    /** Identifier of the `ToolEvent` the run is paused on. */
    toolCallId: z.string(),
    name: z.string(),
    /** The arguments the tool will run with if approved, as JSON text. */
    input: z.string(),
    message: z.string().optional(),
    /** ISO 8601 timestamp after which the request counts as rejected. */
    expiresAt: z.string(),
  }),
  z.object({
    type: z.literal('SourceEvent'),
    /** Identifies the source within the answer. Equal ids are one source. */
    id: z.string(),
    /** What the source is, such as `techdocs` or `catalog`. */
    kind: z.string(),
    title: z.string(),
    /** An `http(s)` URL, or a path relative to the Backstage app. */
    url: z.string().optional(),
    entityRef: z.string().optional(),
    snippet: z.string().optional(),
    /** Identifier of the `ToolEvent` the source was found by. */
    toolCallId: z.string().optional(),
  }),
  z.object({
    type: z.literal('SuggestionsEvent'),
    /** Follow-up prompts for the answer that just ended, at most three. */
    suggestions: z.array(z.string()),
  }),
  z.object({
    type: z.literal('DoneEvent'),
    /** Why the run ended. `approval` means it paused for a decision. */
    finishReason: z.enum(['stop', 'approval', 'cancelled']),
    messageId: z.string(),
  }),
  z.object({
    type: z.literal('ErrorEvent'),
    message: z.string(),
  }),
]);

/**
 * @public
 */
export type ChatEvent = z.TypeOf<typeof EventSchema>;
