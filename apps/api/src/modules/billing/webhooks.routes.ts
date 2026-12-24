import { Router } from 'express';
import type { Deps } from '../../container.js';
import { AppError } from '../../lib/errors.js';
import { parse } from '../../middleware/validate.js';
import { sameSecret, type BillingService } from './billing.service.js';
import { revenueCatWebhookSchema } from './revenuecat.js';

/** Store and provider callbacks. Each one is authenticated and deduplicated. */
export function webhooksRoutes(deps: Deps, billing: BillingService): Router {
  const r = Router();

  r.post('/revenuecat', async (req, res) => {
    const expected = deps.env.REVENUECAT_WEBHOOK_AUTH;
    if (!expected)
      throw new AppError('SERVICE_UNAVAILABLE', 'RevenueCat webhook is not configured');
    if (!sameSecret(req.get('authorization'), expected)) {
      throw new AppError('UNAUTHENTICATED', 'Bad webhook credentials');
    }
    const { event } = parse(revenueCatWebhookSchema, req.body);
    const outcome = await billing.handleRevenueCatEvent(event, req.body);
    // Always 200 once stored, so RevenueCat doesn't retry events we chose to ignore.
    res.json({ outcome });
  });

  return r;
}
