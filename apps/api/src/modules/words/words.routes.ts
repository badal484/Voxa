import {
  findLanguage,
  isChild,
  saveWordBodySchema,
  wordLookupBodySchema,
  type WordInfo,
} from '@voxa/shared';
import { and, eq } from 'drizzle-orm';
import { Router } from 'express';
import type { Deps } from '../../container.js';
import { learnerProfiles, wordLookups } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { authenticate, requireUserId } from '../../middleware/authenticate.js';
import { parse } from '../../middleware/validate.js';
import type { AccessTokens } from '../auth/tokens.js';
import type { LearningService } from '../learning/learning.service.js';

async function limit(deps: Deps, key: string, max: number, windowSeconds: number) {
  const r = await deps.rateLimiter.hit(key, max, windowSeconds);
  if (!r.allowed) {
    throw new AppError('RATE_LIMITED', 'Too many words at once. Please wait a little.', undefined, {
      'Retry-After': String(r.retryAfterSeconds),
    });
  }
}

/** Tap a word: what it means and how to say it, and saving it to the notebook. */
export function wordsRoutes(deps: Deps, learning: LearningService, tokens: AccessTokens): Router {
  const r = Router();
  r.use(authenticate(tokens, deps.now));

  r.post('/lookup', async (req, res) => {
    const userId = requireUserId(req);
    const word = parse(wordLookupBodySchema, req.body).word.toLowerCase().replace(/’/g, "'");
    const [profile] = await deps.db
      .select({ nativeLanguage: learnerProfiles.nativeLanguage, ageBand: learnerProfiles.ageBand })
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, userId));
    const language =
      profile?.nativeLanguage && profile.nativeLanguage !== 'en' ? profile.nativeLanguage : '';
    const childMode = isChild(profile?.ageBand);
    const key = and(
      eq(wordLookups.word, word),
      eq(wordLookups.language, language),
      eq(wordLookups.childMode, childMode),
    );
    const [cached] = await deps.db.select({ info: wordLookups.info }).from(wordLookups).where(key);
    if (cached) {
      res.json(cached.info);
      return;
    }
    // Only new words cost a model call, so only those count towards the limit.
    await limit(deps, `words:lookup:${userId}`, 60, 3600);
    let info: WordInfo;
    try {
      info = await deps.wordLookup.lookup({
        word,
        languageName: language ? (findLanguage(language)?.english ?? null) : null,
        childMode,
      });
    } catch (err) {
      req.log?.warn({ err, word }, 'word lookup failed');
      throw new AppError('SERVICE_UNAVAILABLE', "We couldn't look that word up. Please try again.");
    }
    await deps.db
      .insert(wordLookups)
      .values({ word, language, childMode, info, createdAt: deps.now() })
      .onConflictDoNothing();
    res.json(info);
  });

  r.post('/save', async (req, res) => {
    const userId = requireUserId(req);
    await limit(deps, `words:save:${userId}`, 100, 86_400);
    const body = parse(saveWordBodySchema, req.body);
    await learning.addCards(
      deps.db,
      userId,
      [
        {
          correctionId: null,
          skillId: null,
          category: 'vocabulary',
          original: body.word,
          corrected: body.word,
          explanation: body.meaning,
          explanationNative: body.translation ?? null,
        },
      ],
      deps.now(),
    );
    res.status(204).end();
  });

  return r;
}
