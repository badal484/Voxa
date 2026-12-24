import type { ErrorCode } from '@voxa/shared';

export type ClientErrorCode = ErrorCode | 'NETWORK' | 'TIMEOUT' | 'UNKNOWN';

/** Every failed API call becomes one of these, so screens only handle one error type. */
export class ApiClientError extends Error {
  constructor(
    readonly code: ClientErrorCode,
    message: string,
    readonly status = 0,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }

  /** Field errors from a 422 response, keyed by field path. */
  get fieldErrors(): Record<string, string> {
    const fields = (
      this.details as { fields?: Array<{ path: string; message: string }> } | undefined
    )?.fields;
    return Object.fromEntries((fields ?? []).map((f) => [f.path, f.message]));
  }
}

export const SESSION_ENDING_CODES: ReadonlySet<ClientErrorCode> = new Set([
  'REFRESH_TOKEN_INVALID',
  'REFRESH_TOKEN_REUSED',
  'ACCOUNT_DISABLED',
]);

export function friendlyMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.code === 'NETWORK') return "You're offline. Check your connection and try again.";
    if (err.code === 'TIMEOUT') return 'This is taking too long. Please try again.';
    if (err.code === 'PARENTAL_CONSENT_REQUIRED') return 'A parent needs to say yes first.';
    return err.message;
  }
  return 'Something went wrong. Please try again.';
}
