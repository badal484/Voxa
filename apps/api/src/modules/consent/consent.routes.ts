import { parentActionBodySchema, requestParentalConsentBodySchema } from '@voxa/shared';
import express, { Router } from 'express';
import type { Deps } from '../../container.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { rateLimitByIp } from '../../middleware/rate-limit.js';
import { AppError } from '../../lib/errors.js';
import { parse } from '../../middleware/validate.js';
import type { AccessTokens } from '../auth/tokens.js';
import type { ConsentService } from './consent.service.js';
import { closedPage, deletedPage, parentPage } from './pages.js';

/** The learner's side: ask a parent (POST /v1/me/parental-consent). */
export function learnerConsentRoutes(
  deps: Deps,
  consent: ConsentService,
  tokens: AccessTokens,
): Router {
  const r = Router();
  r.use(authenticate(tokens, deps.now));
  r.get('/', async (req, res) => {
    res.json(await consent.statusFor(requireUserId(req)));
  });
  r.post('/', async (req, res) => {
    const { parentEmail } = parse(requestParentalConsentBodySchema, req.body);
    res.json(await consent.request(requireUserId(req), parentEmail, String(req.id)));
  });
  return r;
}

const NOTICES = {
  approve: 'Thank you. Your child can now talk to the coach.',
  refuse: 'Done. Your child can no longer talk to the coach.',
} as const;

/** The parent's side: a plain web page from the emailed link (no app, no sign-in). */
export function parentConsentRoutes(deps: Deps, consent: ConsentService): Router {
  const r = Router();
  const limit = rateLimitByIp(deps.rateLimiter, 'parent-consent', 60, 900);
  const html = (res: express.Response, status: number, body: string) =>
    res
      .status(status)
      .type('html')
      .set('Cache-Control', 'no-store')
      .set('Referrer-Policy', 'no-referrer')
      .send(body);

  r.get('/:token', limit, async (req, res) => {
    try {
      const row = await consent.byToken(String(req.params.token));
      html(res, 200, parentPage(row.status));
    } catch (err) {
      if (err instanceof AppError && err.code === 'NOT_FOUND') return html(res, 404, closedPage());
      throw err;
    }
  });

  r.post(
    '/:token',
    limit,
    express.urlencoded({ extended: false, limit: '2kb' }),
    async (req, res) => {
      const { action } = parse(parentActionBodySchema, req.body);
      try {
        const row = await consent.decide(String(req.params.token), action);
        if (action === 'delete') return html(res, 200, deletedPage());
        html(res, 200, parentPage(row.status, NOTICES[action]));
      } catch (err) {
        if (err instanceof AppError && err.code === 'NOT_FOUND')
          return html(res, 404, closedPage());
        throw err;
      }
    },
  );
  return r;
}
