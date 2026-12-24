import { activeOfferQuerySchema } from '@voxa/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../../container.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import type { AccessTokens } from '../auth/tokens.js';
import type { OffersService } from './offers.service.js';

const idParamSchema = z.object({ id: z.uuid() });

export function offersRoutes(deps: Deps, offers: OffersService, tokens: AccessTokens): Router {
  const r = Router();
  r.use(authenticate(tokens, deps.now));

  r.get('/active', async (req, res) => {
    const { platform } = parse(activeOfferQuerySchema, req.query);
    res.json({ offer: await offers.active(requireUserId(req), platform ?? null) });
  });

  r.post('/:id/shown', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    await offers.markShown(requireUserId(req), id);
    res.status(204).end();
  });

  r.post('/:id/claim', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    res.json(await offers.claimGrant(requireUserId(req), id));
  });

  return r;
}
