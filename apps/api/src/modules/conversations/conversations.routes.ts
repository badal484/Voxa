import {
  createConversationBodySchema,
  createTextConversationBodySchema,
  rateSessionBodySchema,
  sendTextMessageBodySchema,
} from '@voxa/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../../container.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import { AppError } from '../../lib/errors.js';
import type { AccessTokens } from '../auth/tokens.js';
import type { ConsentService } from '../consent/consent.service.js';
import type { ConversationsService } from './conversations.service.js';

const listQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) });
const idParamSchema = z.object({ id: z.uuid() });

export function conversationsRoutes(
  deps: Deps,
  service: ConversationsService,
  tokens: AccessTokens,
  consent: ConsentService,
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
    await consent.require(userId);
    res.status(201).json(await service.create(userId, scenarioId));
  });

  // ---- Text chat ----
  r.post('/text', async (req, res) => {
    const userId = requireUserId(req);
    const limit = await deps.rateLimiter.hit(`conversations:create:${userId}`, 12, 3600);
    if (!limit.allowed) {
      throw new AppError(
        'RATE_LIMITED',
        'Too many conversations started. Please wait a little.',
        undefined,
        { 'Retry-After': String(limit.retryAfterSeconds) },
      );
    }
    const { scenarioId } = parse(createTextConversationBodySchema, req.body);
    await consent.require(userId);
    res.status(201).json(await service.openText(userId, scenarioId));
  });

  r.get('/:id/text', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    res.json(await service.getText(requireUserId(req), id));
  });

  r.post('/:id/messages', async (req, res) => {
    const userId = requireUserId(req);
    // Each message is a paid model call: a person types far slower than this.
    const limit = await deps.rateLimiter.hit(`conversations:message:${userId}`, 20, 60);
    if (!limit.allowed) {
      throw new AppError('RATE_LIMITED', 'Slow down a little.', undefined, {
        'Retry-After': String(limit.retryAfterSeconds),
      });
    }
    const { id } = parse(idParamSchema, req.params);
    const { text } = parse(sendTextMessageBodySchema, req.body);
    res.json(await service.sendText(userId, id, text));
  });

  r.post('/:id/end', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    res.json(await service.endText(requireUserId(req), id));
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
