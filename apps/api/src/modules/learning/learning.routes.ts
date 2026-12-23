import { reviewBodySchema } from '@voxa/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../../container.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import type { AccessTokens } from '../auth/tokens.js';
import type { LearningService } from './learning.service.js';

const idParamSchema = z.object({ id: z.uuid() });

/** Today's plan, progress, the notebook and "What my coach knows". */
export function learningRoutes(deps: Deps, service: LearningService, tokens: AccessTokens): Router {
  const r = Router();
  // Mounted at /v1 next to other routers, so authenticate per route: unknown paths must still 404.
  const auth = authenticate(tokens, deps.now);

  r.get('/plan/today', auth, async (req, res) => {
    res.json(await service.today(requireUserId(req)));
  });

  r.get('/progress', auth, async (req, res) => {
    res.json(await service.progress(requireUserId(req)));
  });

  r.get('/notebook', auth, async (req, res) => {
    res.json(await service.notebook(requireUserId(req)));
  });

  r.post('/notebook/:id/review', auth, async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const { rating } = parse(reviewBodySchema, req.body);
    res.json(await service.reviewCard(requireUserId(req), id, rating));
  });

  r.get('/memories', auth, async (req, res) => {
    res.json({ items: await service.memories(requireUserId(req)) });
  });

  r.delete('/memories/:id', auth, async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    await service.forget(requireUserId(req), id);
    res.status(204).end();
  });

  r.delete('/memories', auth, async (req, res) => {
    await service.forget(requireUserId(req));
    res.status(204).end();
  });

  return r;
}
