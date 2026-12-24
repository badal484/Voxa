import { cancelFeedbackBodySchema, redeemCodeBodySchema } from '@voxa/shared';
import { Router } from 'express';
import type { Deps } from '../../container.js';
import { cancelFeedback } from '../../db/schema.js';
import { newId } from '../../lib/ids.js';
import { AppError } from '../../lib/errors.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import type { AccessTokens } from '../auth/tokens.js';
import type { BillingService } from './billing.service.js';

async function limit(deps: Deps, key: string, max: number, windowSeconds: number) {
  const r = await deps.rateLimiter.hit(key, max, windowSeconds);
  if (!r.allowed) {
    throw new AppError('RATE_LIMITED', 'Too many tries. Please wait a little.', undefined, {
      'Retry-After': String(r.retryAfterSeconds),
    });
  }
}

/** The learner's plan and today's allowance; purchase sync; promo codes. */
export function billingRoutes(deps: Deps, billing: BillingService, tokens: AccessTokens): Router {
  const r = Router();
  r.use(authenticate(tokens, deps.now));

  r.get('/', async (req, res) => {
    res.json(await billing.entitlement(requireUserId(req)));
  });

  // Called by the app right after a purchase or "Restore purchases".
  r.post('/refresh', async (req, res) => {
    const userId = requireUserId(req);
    await limit(deps, `billing:refresh:${userId}`, 20, 3600);
    res.json(await billing.refresh(userId));
  });

  r.post('/redeem', async (req, res) => {
    const userId = requireUserId(req);
    // Slows down guessing codes.
    await limit(deps, `billing:redeem:${userId}`, 10, 3600);
    const { code } = parse(redeemCodeBodySchema, req.body);
    res.json(await billing.redeemCode(userId, code));
  });

  // "Before you go, what's the reason?" Optional; cancelling itself happens in the store.
  r.post('/cancel-feedback', async (req, res) => {
    const userId = requireUserId(req);
    await limit(deps, `billing:cancel-feedback:${userId}`, 5, 86_400);
    const body = parse(cancelFeedbackBodySchema, req.body);
    const e = await billing.entitlement(userId);
    await deps.db.insert(cancelFeedback).values({
      id: newId(),
      userId,
      plan: e.plan,
      store: e.store,
      reason: body.reason,
      note: body.note || null,
      createdAt: deps.now(),
    });
    res.status(204).end();
  });

  return r;
}
