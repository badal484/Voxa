import { Router } from 'express';
import {
  googleSignInBodySchema,
  logoutBodySchema,
  refreshBodySchema,
  requestOtpBodySchema,
  verifyOtpBodySchema,
  type AuthResponse,
  type RequestOtpResponse,
  type TokenPair,
} from '@voxa/shared';
import type { Deps } from '../../container.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { rateLimitByIp } from '../../middleware/rate-limit.js';
import { parse } from '../../middleware/validate.js';
import type { AuthService } from './auth.service.js';
import type { AccessTokens } from './tokens.js';

export function authRoutes(deps: Deps, auth: AuthService, tokens: AccessTokens): Router {
  const r = Router();
  const limitOtp = rateLimitByIp(deps.rateLimiter, 'otp', 20, 3600);
  const limitVerify = rateLimitByIp(deps.rateLimiter, 'verify', 30, 900);
  const limitRefresh = rateLimitByIp(deps.rateLimiter, 'refresh', 120, 900);

  r.post('/email/request-code', limitOtp, async (req, res) => {
    const { email } = parse(requestOtpBodySchema, req.body);
    const result = await auth.requestOtp(email, String(req.id));
    const body: RequestOtpResponse = { sent: true, ...result };
    res.status(202).json(body);
  });

  r.post('/email/verify', limitVerify, async (req, res) => {
    const { email, code, device } = parse(verifyOtpBodySchema, req.body);
    const body: AuthResponse = await auth.verifyOtp(email, code, device);
    res.status(200).json(body);
  });

  r.post('/google', limitVerify, async (req, res) => {
    const { idToken, device } = parse(googleSignInBodySchema, req.body);
    const body: AuthResponse = await auth.signInWithGoogle(idToken, device);
    res.status(200).json(body);
  });

  r.post('/refresh', limitRefresh, async (req, res) => {
    const { refreshToken } = parse(refreshBodySchema, req.body);
    const body: TokenPair = await auth.refresh(refreshToken);
    res.json(body);
  });

  r.post('/logout', authenticate(tokens, deps.now), async (req, res) => {
    const { refreshToken } = parse(logoutBodySchema, req.body);
    await auth.logout(refreshToken, requireUserId(req));
    res.status(204).end();
  });

  return r;
}
