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

import type { TextMessagePartComponent } from '@assistant-ui/react';
import { MarkdownContent } from '../MarkdownContent';

/**
 * Renders a text part of an assistant turn as formatted markdown. The text
 * grows as fragments arrive, so the part re-renders with what has been
 * received so far.
 */
export const MarkdownText: TextMessagePartComponent = ({ text }) =>
  text ? <MarkdownContent content={text} copyableCode /> : null;
