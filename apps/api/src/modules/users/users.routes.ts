import { Router } from 'express';
import { updateProfileBodySchema, type Me } from '@voxa/shared';
import type { Deps } from '../../container.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import type { AuthService } from '../auth/auth.service.js';
import type { AccessTokens } from '../auth/tokens.js';
import { dataExportEmail } from '../../infra/mailer.js';
import { AppError } from '../../lib/errors.js';
import { buildDataExport } from './export.js';
import type { UsersService } from './users.service.js';

export function usersRoutes(
  deps: Deps,
  users: UsersService,
  auth: AuthService,
  tokens: AccessTokens,
): Router {
  const r = Router();
  r.use(authenticate(tokens, deps.now));

  r.get('/', async (req, res) => {
    const body: Me = await users.getMe(requireUserId(req));
    res.json(body);
  });

  r.patch('/profile', async (req, res) => {
    const changes = parse(updateProfileBodySchema, req.body);
    const body: Me = await users.updateProfile(requireUserId(req), changes);
    res.json(body);
  });

  /** A copy of all the learner's data, emailed to the account's address (never to anyone else). */
  r.post('/export', async (req, res) => {
    const userId = requireUserId(req);
    const gate = await deps.rateLimiter.hit(`export:${userId}`, 1, 12 * 3600);
    if (!gate.allowed)
      throw new AppError(
        'RATE_LIMITED',
        'We already sent your data recently. Check your email, or try again later.',
        { retryAfterSeconds: gate.retryAfterSeconds },
        { 'Retry-After': String(gate.retryAfterSeconds) },
      );
    const data = await buildDataExport(deps, userId);
    const day = data.exportedAt.slice(0, 10);
    await deps.sendEmail(
      dataExportEmail(data.account.email, `voxa-data-${day}.json`, JSON.stringify(data, null, 2)),
      String(req.id),
    );
    deps.logger.info({ userId, requestId: req.id }, 'data export emailed');
    res.status(202).json({ sentTo: data.account.email });
  });

  r.delete('/', async (req, res) => {
    const userId = requireUserId(req);
    await users.requestDeletion(userId);
    await auth.revokeAllForUser(userId);
    res.status(202).json({ deletionScheduled: true, graceDays: 30 });
  });

  return r;
}
