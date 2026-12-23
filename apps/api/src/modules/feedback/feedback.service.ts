import { findLanguage, findScenario } from '@voxa/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { conversationSessions, corrections, learnerProfiles } from '../../db/schema.js';
import type { Logger } from '../../lib/logger.js';
import { newId } from '../../lib/ids.js';
import type { FeedbackAnalyzer, FeedbackResult } from './analyzer.js';

const MAX_CORRECTIONS = 3;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const normalise = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Keeps only corrections that are real changes, quoted from what the learner said. */
export function sanitiseCorrections(
  result: FeedbackResult,
  learnerText: string,
): FeedbackResult['corrections'] {
  const said = new Set(normalise(learnerText).split(' '));
  const seen = new Set<string>();
  return result.corrections
    .filter((c) => {
      const original = normalise(c.original);
      if (!original || original === normalise(c.corrected)) return false;
      if (seen.has(original)) return false;
      seen.add(original);
      // The quote must come from the learner (allow small differences from speech recognition).
      const quoteWords = original.split(' ');
      const found = quoteWords.filter((w) => said.has(w)).length;
      return found / quoteWords.length >= 0.8;
    })
    .slice(0, MAX_CORRECTIONS);
}

export class FeedbackService {
  constructor(
    private readonly db: Db,
    private readonly analyzer: FeedbackAnalyzer,
    private readonly logger: Logger,
  ) {}

  /** Runs the analysis for one session. Idempotent: a finished session is left alone. */
  async process(sessionId: string): Promise<'ready' | 'skipped'> {
    const { db } = this;
    const [s] = await db
      .select()
      .from(conversationSessions)
      .where(eq(conversationSessions.id, sessionId));
    if (!s || (s.feedbackStatus !== 'pending' && s.feedbackStatus !== 'processing'))
      return 'skipped';

    await db
      .update(conversationSessions)
      .set({ feedbackStatus: 'processing' })
      .where(eq(conversationSessions.id, sessionId));

    const [profile] = await db
      .select()
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, s.userId));
    const scenario = findScenario(s.scenarioId);
    const transcript = (s.transcript ?? []).map((t) => ({ role: t.role, text: t.text }));
    const language = profile?.nativeLanguage ? findLanguage(profile.nativeLanguage) : undefined;

    const result = await this.analyzer.analyze({
      scenarioTitle: scenario?.title ?? s.scenarioId,
      learnerTask: scenario?.learnerTask ?? 'Have a conversation.',
      learner: {
        nativeLanguageName: language?.english ?? null,
        cefrLevel: profile?.cefrLevel ?? null,
        goal: profile?.goal ?? null,
        correctionStyle: profile?.correctionStyle ?? 'balanced',
      },
      transcript,
    });

    const learnerText = transcript
      .filter((t) => t.role === 'learner')
      .map((t) => t.text)
      .join(' ');
    const fixes = sanitiseCorrections(result, learnerText);
    const isEnglish = language?.code === 'en';

    await db.transaction(async (tx) => {
      await tx.delete(corrections).where(eq(corrections.sessionId, sessionId));
      if (fixes.length > 0) {
        await tx.insert(corrections).values(
          fixes.map((c, i) => ({
            id: newId(),
            sessionId,
            userId: s.userId,
            position: i + 1,
            category: c.category,
            original: clip(c.original, 600),
            corrected: clip(c.corrected, 600),
            explanation: clip(c.explanation, 600),
            explanationNative:
              isEnglish || !c.explanationNative ? null : clip(c.explanationNative, 800),
          })),
        );
      }
      await tx
        .update(conversationSessions)
        .set({ feedbackStatus: 'ready', praise: clip(result.praise, 600) })
        .where(eq(conversationSessions.id, sessionId));
    });

    this.logger.info(
      { sessionId, corrections: fixes.length, dropped: result.corrections.length - fixes.length },
      'feedback ready',
    );
    return 'ready';
  }

  /** After the last retry fails, show the learner a clear state instead of an endless spinner. */
  async markFailed(sessionId: string): Promise<void> {
    await this.db
      .update(conversationSessions)
      .set({ feedbackStatus: 'failed' })
      .where(
        and(
          eq(conversationSessions.id, sessionId),
          inArray(conversationSessions.feedbackStatus, ['pending', 'processing']),
        ),
      );
  }
}
