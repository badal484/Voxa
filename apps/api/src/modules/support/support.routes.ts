import { createSupportTicketBodySchema, supportMessageBodySchema } from '@voxa/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../../container.js';
import { AppError } from '../../lib/errors.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import type { AccessTokens } from '../auth/tokens.js';
import type { SupportService } from './support.service.js';

const idParam = z.object({ id: z.uuid() });

/** The learner's help requests: write to the team and read their replies. */
export function supportRoutes(deps: Deps, service: SupportService, tokens: AccessTokens): Router {
  const r = Router();
  r.use(authenticate(tokens, deps.now));

  const limit = async (key: string, max: number, windowSeconds: number) => {
    const hit = await deps.rateLimiter.hit(key, max, windowSeconds);
    if (!hit.allowed) {
      throw new AppError('RATE_LIMITED', 'Please wait a little before writing again.', undefined, {
        'Retry-After': String(hit.retryAfterSeconds),
      });
    }
  };

  r.get('/tickets', async (req, res) => {
    const userId = requireUserId(req);
    const [list, unread] = await Promise.all([service.list(userId), service.unreadCount(userId)]);
    res.json({ ...list, unread });
  });

  r.post('/tickets', async (req, res) => {
    const userId = requireUserId(req);
    await limit(`support:create:${userId}`, 10, 3600);
    const body = parse(createSupportTicketBodySchema, req.body);
    res.status(201).json(await service.create(userId, body));
  });

  r.get('/tickets/:id', async (req, res) => {
    res.json(await service.get(requireUserId(req), parse(idParam, req.params).id));
  });

  r.post('/tickets/:id/messages', async (req, res) => {
    const userId = requireUserId(req);
    await limit(`support:message:${userId}`, 30, 3600);
    const { message } = parse(supportMessageBodySchema, req.body);
    res.json(await service.reply(userId, parse(idParam, req.params).id, message));
  });

  r.post('/tickets/:id/resolve', async (req, res) => {
    res.json(await service.resolveOwn(requireUserId(req), parse(idParam, req.params).id));
  });

  return r;
}
