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

const MAX_REASON_LENGTH = 300;

/** Credential shaped text a provider message may echo back. */
const SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\bsk-[A-Za-z0-9_-]{8,}/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{12,}\b/g,
  /(authorization|x-api-key|api[-_]?key|secret[-_]?access[-_]?key|session[-_]?token)\s*[:=]\s*\S+/gi,
];

function statusOf(error: any): number | undefined {
  const status =
    error?.$metadata?.httpStatusCode ??
    error?.status ??
    error?.statusCode ??
    error?.cause?.$metadata?.httpStatusCode ??
    error?.cause?.status;
  return typeof status === 'number' ? status : undefined;
}

function redact(text: string, secrets: string[]): string {
  let result = text;
  for (const secret of secrets) {
    if (secret) {
      result = result.split(secret).join('[redacted]');
    }
  }
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(pattern, '[redacted]');
  }
  return result;
}

/**
 * Reduces a provider error to a status and a reason for an `ErrorEvent`.
 *
 * The message is built from allowed fields only (the HTTP status, the error
 * name and its message). The error itself is never stringified, so request
 * headers and configuration that it carries cannot leak. `secrets` are values,
 * such as an API key, that must not appear even if the provider echoes them.
 *
 * @internal
 */
export function describeProviderError(
  error: unknown,
  secrets: string[] = [],
): string {
  const status = statusOf(error);
  const name =
    typeof (error as any)?.name === 'string' && (error as any).name !== 'Error'
      ? (error as any).name
      : undefined;
  const message =
    typeof (error as any)?.message === 'string' ? (error as any).message : '';
  const reason = redact(
    [name, message].filter(Boolean).join(': ') || 'Unknown error',
    secrets,
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_REASON_LENGTH);
  return status !== undefined
    ? `Request failed (status ${status}): ${reason}`
    : `Request failed: ${reason}`;
}
