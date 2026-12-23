import { createConversationBodySchema, rateSessionBodySchema } from '@voxa/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../../container.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import { AppError } from '../../lib/errors.js';
import type { AccessTokens } from '../auth/tokens.js';
import type { ConversationsService } from './conversations.service.js';

const listQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) });
const idParamSchema = z.object({ id: z.uuid() });

export function conversationsRoutes(
  deps: Deps,
  service: ConversationsService,
  tokens: AccessTokens,
): Router {
  const r = Router();
  r.use(authenticate(tokens, deps.now));

  r.post('/', async (req, res) => {
    const userId = requireUserId(req);
    // Each start costs real money (voice + AI): stop rapid retries and scripted abuse.
    const limit = await deps.rateLimiter.hit(`conversations:create:${userId}`, 12, 3600);
    if (!limit.allowed) {
      throw new AppError(
        'RATE_LIMITED',
        'Too many conversations started. Please wait a little.',
        undefined,
        {
          'Retry-After': String(limit.retryAfterSeconds),
        },
      );
    }
    const { scenarioId } = parse(createConversationBodySchema, req.body);
    res.status(201).json(await service.create(userId, scenarioId));
  });

  r.get('/', async (req, res) => {
    const { limit } = parse(listQuerySchema, req.query);
    res.json({ items: await service.list(requireUserId(req), limit) });
  });

  r.get('/:id', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    res.json(await service.get(requireUserId(req), id));
  });

  r.post('/:id/rating', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const { confidence } = parse(rateSessionBodySchema, req.body);
    await service.rate(requireUserId(req), id, confidence);
    res.status(204).end();
  });

  return r;
}
