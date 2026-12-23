import type { RequestHandler } from 'express';
import type { RateLimiter } from '../infra/rate-limit.js';
import { AppError } from '../lib/errors.js';

/** Per-IP rate limit for a route group. */
export function rateLimitByIp(
  limiter: RateLimiter,
  name: string,
  limit: number,
  windowSeconds: number,
): RequestHandler {
  return async (req, res, next) => {
    const result = await limiter.hit(`${name}:ip:${req.ip}`, limit, windowSeconds);
    res.setHeader('RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      throw new AppError('RATE_LIMITED', 'Too many requests. Please wait a moment.', undefined, {
        'Retry-After': String(result.retryAfterSeconds),
      });
    }
    next();
  };
}
