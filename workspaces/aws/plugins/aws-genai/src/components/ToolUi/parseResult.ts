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
import type { z } from 'zod';

/**
 * Reads a tool's result, which arrives as JSON text, against `schema`. The
 * registry may wrap an action's output in `output`. Throws when the result
 * does not fit, which the tool UI boundary turns into the generic card.
 */
export function parseResult<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  result: unknown,
): T {
  let value: unknown = result;
  if (typeof value === 'string') {
    value = JSON.parse(value);
  }
  const wrapped = (value as { output?: unknown } | null)?.output;
  const parsed = schema.safeParse(
    wrapped !== null && typeof wrapped === 'object' ? wrapped : value,
  );
  if (!parsed.success) {
    throw new Error('The result is not in the shape this view reads');
  }
  return parsed.data;
}
