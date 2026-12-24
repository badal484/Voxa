import { registerDeviceBodySchema, updatePreferencesBodySchema } from '@voxa/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../../container.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import type { AccessTokens } from '../auth/tokens.js';
import type { NotificationsService } from './notifications.service.js';

const idParamSchema = z.object({ id: z.uuid() });

/** Devices, the in-app inbox and notification settings. */
export function notificationsRoutes(
  deps: Deps,
  service: NotificationsService,
  tokens: AccessTokens,
): Router {
  const r = Router();
  r.use(authenticate(tokens, deps.now));

  r.post('/devices', async (req, res) => {
    const body = parse(registerDeviceBodySchema, req.body);
    res.status(201).json(await service.registerDevice(requireUserId(req), body));
  });

  r.delete('/devices/:id', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    await service.unregisterDevice(requireUserId(req), id);
    res.status(204).end();
  });

  r.get('/inbox', async (req, res) => {
    res.json(await service.inbox(requireUserId(req)));
  });

  r.post('/read-all', async (req, res) => {
    await service.markRead(requireUserId(req), 'all');
    res.status(204).end();
  });

  r.post('/:id/read', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    await service.markRead(requireUserId(req), id);
    res.status(204).end();
  });

  // The learner tapped the push.
  r.post('/:id/opened', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    await service.markRead(requireUserId(req), id, true);
    res.status(204).end();
  });

  r.get('/preferences', async (req, res) => {
    res.json(await service.preferences(requireUserId(req)));
  });

  r.put('/preferences', async (req, res) => {
    const body = parse(updatePreferencesBodySchema, req.body);
    res.json(await service.updatePreferences(requireUserId(req), body));
  });

  return r;
}
