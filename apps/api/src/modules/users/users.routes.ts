import { Router } from 'express';
import { updateProfileBodySchema, type Me } from '@voxa/shared';
import type { Deps } from '../../container.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import type { AuthService } from '../auth/auth.service.js';
import type { AccessTokens } from '../auth/tokens.js';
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

  r.delete('/', async (req, res) => {
    const userId = requireUserId(req);
    await users.requestDeletion(userId);
    await auth.revokeAllForUser(userId);
    res.status(202).json({ deletionScheduled: true, graceDays: 30 });
  });

  return r;
}
