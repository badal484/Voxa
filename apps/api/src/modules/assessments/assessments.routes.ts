import { createAssessmentBodySchema } from '@voxa/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../../container.js';
import { AppError } from '../../lib/errors.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import type { AccessTokens } from '../auth/tokens.js';
import type { ConsentService } from '../consent/consent.service.js';
import type { AssessmentsService } from './assessments.service.js';

const idParamSchema = z.object({ id: z.uuid() });

export function assessmentsRoutes(
  deps: Deps,
  service: AssessmentsService,
  tokens: AccessTokens,
  consent: ConsentService,
): Router {
  const r = Router();
  r.use(authenticate(tokens, deps.now));

  r.post('/', async (req, res) => {
    const userId = requireUserId(req);
    // Shares the voice-session budget with conversations.
    const limit = await deps.rateLimiter.hit(`conversations:create:${userId}`, 12, 3600);
    if (!limit.allowed) {
      throw new AppError(
        'RATE_LIMITED',
        'Too many sessions started. Please wait a little.',
        undefined,
        {
          'Retry-After': String(limit.retryAfterSeconds),
        },
      );
    }
    const body = parse(createAssessmentBodySchema, req.body);
    await consent.require(userId);
    res.status(201).json(await service.create(userId, body));
  });

  r.get('/:id', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    res.json(await service.get(requireUserId(req), id));
  });

  return r;
}
