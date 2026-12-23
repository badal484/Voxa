import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';
import type { AccessTokens } from '../modules/auth/tokens.js';

declare module 'express-serve-static-core' {
  interface Request {
    auth?: { userId: string; familyId: string };
  }
}

export function authenticate(tokens: AccessTokens, now: () => Date): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new AppError('UNAUTHENTICATED', 'Please sign in');
    req.auth = await tokens.verify(header.slice(7).trim(), now());
    next();
  };
}

/** For handlers behind `authenticate`: returns the signed-in user id. */
export function requireUserId(req: Parameters<RequestHandler>[0]): string {
  if (!req.auth) throw new AppError('UNAUTHENTICATED', 'Please sign in');
  return req.auth.userId;
}
