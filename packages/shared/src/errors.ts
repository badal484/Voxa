import { z } from 'zod';

/** Stable machine-readable error codes. Clients switch on these, never on messages. */
export const ERROR_CODES = [
  'BAD_REQUEST',
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'TOKEN_EXPIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'OTP_INVALID',
  'OTP_EXPIRED',
  'OTP_TOO_MANY_ATTEMPTS',
  'REFRESH_TOKEN_INVALID',
  'REFRESH_TOKEN_REUSED',
  'ACCOUNT_DISABLED',
  /** The plan's daily allowance is used up; the app shows the paywall. */
  'PLAN_LIMIT_REACHED',
  /** Admin sign-in needs the authenticator code. */
  'TOTP_REQUIRED',
  'TOTP_INVALID',
  /** A child (under 13) needs a parent's approval before talking to the coach. */
  'PARENTAL_CONSENT_REQUIRED',
  'INTERNAL',
  'SERVICE_UNAVAILABLE',
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    requestId: z.string().optional(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
