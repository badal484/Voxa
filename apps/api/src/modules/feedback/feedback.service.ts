import { cefrIndex, findSkill, goalWeight, SKILLS, type EvidenceKind } from '@voxa/learning-engine';
import { cefrLevelSchema, findLanguage, findScenario, isChild, type Goal } from '@voxa/shared';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  coachMemories,
  conversationSessions,
  corrections,
  learnerProfiles,
} from '../../db/schema.js';
import type { Logger } from '../../lib/logger.js';
import { newId } from '../../lib/ids.js';
import type { EvidenceInput, LearningService } from '../learning/learning.service.js';
import type { FeedbackAnalyzer, FeedbackResult } from './analyzer.js';

const MAX_SKILLS_IN_PROMPT = 60;
const MAX_EVIDENCE = 10;

const MAX_CORRECTIONS = 3;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const normalise = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

/** True when most words of the quote were said by the learner (speech recognition varies). */
function quotedFromLearner(quote: string, said: ReadonlySet<string>): boolean {
  const words = normalise(quote).split(' ').filter(Boolean);
  if (words.length === 0) return false;
  return words.filter((w) => said.has(w)).length / words.length >= 0.8;
}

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
      return quotedFromLearner(c.original, said);
    })
    .map((c) => ({ ...c, skillId: c.skillId && findSkill(c.skillId) ? c.skillId : null }))
    .slice(0, MAX_CORRECTIONS);
}

/**
 * Turns the analysis into mastery evidence: known skills only, quoted from the learner, at most
 * one mistake per skill per session (a correction and an observation of the same error count
 * once), and correct use of a skill the scenario targets counts as targeted, not spontaneous.
 */
export function evidenceFrom(
  result: FeedbackResult,
  fixes: FeedbackResult['corrections'],
  learnerText: string,
  scenarioSkills: readonly string[],
): EvidenceInput[] {
  const said = new Set(normalise(learnerText).split(' '));
  const out: EvidenceInput[] = [];
  const perSkill = new Map<string, number>();
  const wrong = new Set<string>();
  const push = (skillId: string, kind: EvidenceKind, quote: string) => {
    if ((perSkill.get(skillId) ?? 0) >= 2 || out.length >= MAX_EVIDENCE) return;
    if (kind === 'free_incorrect') {
      if (wrong.has(skillId)) return;
      wrong.add(skillId);
    }
    perSkill.set(skillId, (perSkill.get(skillId) ?? 0) + 1);
    out.push({ skillId, kind, quote });
  };
  for (const c of fixes) if (c.skillId) push(c.skillId, 'free_incorrect', c.original);
  for (const e of result.skillEvidence) {
    if (!findSkill(e.skillId) || !quotedFromLearner(e.quote, said)) continue;
    const kind: EvidenceKind =
      e.outcome === 'correct'
        ? scenarioSkills.includes(e.skillId)
          ? 'targeted_correct'
          : 'free_correct'
        : e.outcome === 'incorrect'
          ? 'free_incorrect'
          : e.outcome === 'avoided'
            ? 'avoided'
            : 'self_corrected';
    push(e.skillId, kind, e.quote);
  }
  return out;
}

/** The skills worth looking for: the scenario's, then those that matter for this learner. */
export function candidateSkills(
  goal: Goal | null,
  level: string | null,
  scenarioSkills: readonly string[],
) {
  const parsed = cefrLevelSchema.safeParse(level);
  const max = parsed.success ? cefrIndex(parsed.data) + 1 : 3;
  const fromScenario = scenarioSkills.map(findSkill).filter((s) => !!s);
  const others = SKILLS.filter(
    (s) =>
      !scenarioSkills.includes(s.id) &&
      s.type !== 'can_do' &&
      cefrIndex(s.cefr) <= max &&
      goalWeight(s, goal) >= 0.3,
  ).sort((a, b) => goalWeight(b, goal) - goalWeight(a, goal));
  return [...fromScenario, ...others]
    .slice(0, MAX_SKILLS_IN_PROMPT)
    .map((s) => ({ id: s.id, title: s.title }));
}

export class FeedbackService {
  constructor(
    private readonly db: Db,
    private readonly analyzer: FeedbackAnalyzer,
    private readonly learning: LearningService,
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
    const scenarioSkills: readonly string[] = scenario?.skills ?? [];
    const known = await db
      .select({ text: coachMemories.text })
      .from(coachMemories)
      .where(eq(coachMemories.userId, s.userId))
      .orderBy(desc(coachMemories.createdAt))
      .limit(20);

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
      skills: candidateSkills(
        (profile?.goal as Goal | null) ?? null,
        profile?.cefrLevel ?? null,
        scenarioSkills,
      ),
      knownMemories: known.map((m) => m.text),
    });

    const learnerText = transcript
      .filter((t) => t.role === 'learner')
      .map((t) => t.text)
      .join(' ');
    const fixes = sanitiseCorrections(result, learnerText);
    const evidence = evidenceFrom(result, fixes, learnerText, scenarioSkills);
    const isEnglish = language?.code === 'en';
    const at = s.endedAt ?? new Date();

    await db.transaction(async (tx) => {
      await tx.delete(corrections).where(eq(corrections.sessionId, sessionId));
      const rows = fixes.map((c, i) => ({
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
        skillId: c.skillId,
      }));
      if (rows.length > 0) await tx.insert(corrections).values(rows);
      await this.learning.addCards(
        tx,
        s.userId,
        rows.map((r) => ({ ...r, correctionId: r.id })),
        at,
      );
      await this.learning.recordEvidence(tx, s.userId, sessionId, evidence, at);
      // Child mode: nothing personal is kept about under-13s.
      const keep = isChild(profile?.ageBand) ? [] : result.memories.slice(0, 3);
      await this.learning.addMemories(tx, s.userId, sessionId, keep, at);
      await tx
        .update(conversationSessions)
        .set({ feedbackStatus: 'ready', praise: clip(result.praise, 600) })
        .where(eq(conversationSessions.id, sessionId));
    });

    this.logger.info(
      {
        sessionId,
        corrections: fixes.length,
        dropped: result.corrections.length - fixes.length,
        evidence: evidence.length,
        memories: isChild(profile?.ageBand) ? 0 : Math.min(3, result.memories.length),
      },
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
