import { assessmentAnswerBodySchema, completeSessionBodySchema } from '@voxa/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { Deps } from '../../container.js';
import { sha256, safeEqualHex } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import { parse } from '../../middleware/validate.js';
import type { AssessmentsService } from '../assessments/assessments.service.js';
import type { ConversationsService } from '../conversations/conversations.service.js';

const idParamSchema = z.object({ id: z.uuid() });

/** Service-to-service auth for the voice agent: a shared key, compared in constant time. */
function requireInternalKey(deps: Deps): RequestHandler {
  const expected = sha256(deps.env.INTERNAL_API_KEY);
  return (req, _res, next) => {
    const header = req.headers.authorization ?? '';
    const given = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!given || !safeEqualHex(sha256(given), expected)) {
      throw new AppError('UNAUTHENTICATED', 'Invalid internal key');
    }
    next();
  };
}

export function internalRoutes(
  deps: Deps,
  conversations: ConversationsService,
  assessments: AssessmentsService,
): Router {
  const r = Router();
  r.use(requireInternalKey(deps));

  r.get('/sessions/:id/context', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    res.json(await conversations.agentContext(id));
  });

  r.post('/sessions/:id/complete', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(completeSessionBodySchema, req.body);
    res.json(await conversations.complete(id, body, String(req.id)));
  });

  r.post('/assessments/:id/answers', async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(assessmentAnswerBodySchema, req.body);
    res.json(await assessments.answer(id, body));
  });

  return r;
}
