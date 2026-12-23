import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

export const hmac = (secret: string, value: string): string =>
  createHmac('sha256', secret).update(value).digest('hex');

/** Constant-time comparison of two hex strings. */
export function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Uniformly random 6-digit code, keeping leading zeros. */
export const sixDigitCode = (): string => randomInt(0, 1_000_000).toString().padStart(6, '0');

/** 256-bit opaque token, URL-safe. */
export const opaqueToken = (): string => randomBytes(32).toString('base64url');
