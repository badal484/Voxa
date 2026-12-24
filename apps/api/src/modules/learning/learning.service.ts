import {
  applyEvidence,
  buildJourney,
  CHECKIN_INTERVAL_DAYS,
  findSkill,
  focusForScenario,
  goalWeight,
  initialState,
  isBeaten,
  newReviewState,
  planToday,
  previewIntervals,
  review,
  SKILLS,
  type EvidenceKind,
  type LearnerSnapshot,
  type ReviewRating,
  type SkillState,
} from '@voxa/learning-engine';
import {
  cefrLevelSchema,
  findScenario,
  SCENARIOS,
  STREAK_FREEZES_PER_MONTH,
  type CefrLevel,
  type Goal,
  type Memory,
  type Notebook,
  type Plan,
  type Streak,
  type StreakEvent,
  type NotebookCard,
  type Progress,
  type TodayPlan,
} from '@voxa/shared';
import { and, asc, desc, eq, gt, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import type { Db } from '../../db/client.js';
import {
  assessments,
  coachMemories,
  conversationSessions,
  learnerProfiles,
  learnerSkills,
  notebookCards,
  skillEvidence,
  streakFreezes,
  type LearnerProfileRow,
  type NotebookCardRow,
} from '../../db/schema.js';
import {
  bestStreak,
  daysApart,
  daysToFreeze,
  localDay,
  previousDay,
  runEndingAt,
  streakWithFreezes,
} from '../../lib/days.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';

/** A database handle or an open transaction. */
export type DbLike = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

export const MAX_MEMORIES = 40;
const MEMORIES_IN_CONTEXT = 8;

const GOAL_PHRASES: Record<Goal, string> = {
  job_interview: 'job interviews',
  work: 'English at work',
  study_abroad: 'studying abroad',
  travel: 'travelling',
  exam: 'your exam',
  daily_life: 'everyday conversations',
};

export const fingerprint = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

const levelOf = (p: LearnerProfileRow | undefined): CefrLevel | null => {
  const parsed = cefrLevelSchema.safeParse(p?.cefrLevel);
  return parsed.success ? parsed.data : null;
};

export interface EvidenceInput {
  skillId: string;
  kind: EvidenceKind;
  quote?: string;
}

export interface NewCardInput {
  /** Null for words the learner saved themselves. */
  correctionId: string | null;
  skillId: string | null;
  category: string;
  original: string;
  corrected: string;
  explanation: string;
  explanationNative: string | null;
}

export interface NewMemoryInput {
  text: string;
  kind: Memory['kind'];
}

export class LearningService {
  constructor(
    private readonly deps: Pick<Deps, 'db' | 'now'>,
    /** The learner's plan, for how many streak freezes they get. Free when unknown. */
    private readonly planOf: (userId: string) => Promise<Plan> = async () => 'free',
  ) {}

  /**
   * The learner's streak. Uses freezes, when they have some left this month, to cover days missed
   * since their last practice, so a busy day doesn't wipe out weeks of work.
   */
  async streak(userId: string, timeZone: string | null | undefined): Promise<Streak> {
    const { db, now } = this.deps;
    const [times, rows, plan] = await Promise.all([
      this.practiceTimes(userId),
      db
        .select({ day: streakFreezes.day, month: streakFreezes.month })
        .from(streakFreezes)
        .where(eq(streakFreezes.userId, userId)),
      this.planOf(userId),
    ]);
    const practised = new Set(times.map((t) => localDay(t, timeZone)));
    const frozen = new Set(rows.map((r) => r.day));
    const today = localDay(now(), timeZone);
    const month = today.slice(0, 7);
    const perMonth = STREAK_FREEZES_PER_MONTH[plan];
    let used = rows.filter((r) => r.month === month).length;

    const gap = daysToFreeze(practised, frozen, today, Math.max(0, perMonth - used));
    if (gap.length) {
      await db
        .insert(streakFreezes)
        .values(gap.map((day) => ({ id: newId(), userId, day, month })))
        .onConflictDoNothing();
      for (const d of gap) frozen.add(d);
      used += gap.length;
    }

    const practisedToday = practised.has(today);
    let event: StreakEvent | null = null;
    const yesterday = previousDay(today);
    if (!practisedToday && frozen.has(yesterday)) {
      let days = 0;
      for (let d = yesterday; frozen.has(d); d = previousDay(d)) days++;
      event = { type: 'frozen', id: `frozen:${yesterday}`, days };
    } else if (!practisedToday && !practised.has(yesterday)) {
      const last = [...practised]
        .filter((d) => d < today)
        .sort()
        .at(-1);
      if (last) {
        const previous = runEndingAt(last, practised, frozen);
        const daysAway = daysApart(last, today);
        if (previous >= 3 && daysAway >= 2)
          event = { type: 'lost', id: `lost:${last}`, previous, daysAway };
      }
    }
    return {
      days: streakWithFreezes(practised, frozen, today),
      best: bestStreak(practised, frozen),
      practisedToday,
      freezesLeft: Math.max(0, perMonth - used),
      freezesPerMonth: perMonth,
      event,
    };
  }

  private async profile(db: DbLike, userId: string) {
    const [p] = await db.select().from(learnerProfiles).where(eq(learnerProfiles.userId, userId));
    return p;
  }

  /** The learner model the engine works with. */
  async snapshot(userId: string, db: DbLike = this.deps.db): Promise<LearnerSnapshot> {
    const [profile, rows] = await Promise.all([
      this.profile(db, userId),
      db.select().from(learnerSkills).where(eq(learnerSkills.userId, userId)),
    ]);
    return {
      goal: (profile?.goal as Goal | null) ?? null,
      level: levelOf(profile),
      skills: new Map(rows.map((r) => [r.skillId, r.state as SkillState])),
    };
  }

  // ---- Writing evidence (called by the feedback job inside its transaction) ----

  async recordEvidence(
    db: DbLike,
    userId: string,
    sessionId: string | null,
    evidence: readonly EvidenceInput[],
    at: Date,
  ): Promise<void> {
    const known = evidence.filter((e) => findSkill(e.skillId));
    if (known.length === 0) return;
    const profile = await this.profile(db, userId);
    const ids = [...new Set(known.map((e) => e.skillId))];
    const rows = await db
      .select()
      .from(learnerSkills)
      .where(and(eq(learnerSkills.userId, userId), inArray(learnerSkills.skillId, ids)));
    const states = new Map(rows.map((r) => [r.skillId, r.state as SkillState]));

    for (const e of known) {
      const current =
        states.get(e.skillId) ?? initialState(findSkill(e.skillId)!.cefr, levelOf(profile));
      states.set(e.skillId, applyEvidence(current, e.kind, at));
    }

    await db.insert(skillEvidence).values(
      known.map((e) => ({
        id: newId(),
        userId,
        sessionId,
        skillId: e.skillId,
        kind: e.kind,
        quote: e.quote ? e.quote.slice(0, 400) : null,
        createdAt: at,
      })),
    );
    for (const id of ids) {
      const state = states.get(id)!;
      await db
        .insert(learnerSkills)
        .values({
          userId,
          skillId: id,
          state,
          mastery: state.mastery,
          masteredAt: state.masteredAt ? new Date(state.masteredAt) : null,
          updatedAt: at,
        })
        .onConflictDoUpdate({
          target: [learnerSkills.userId, learnerSkills.skillId],
          set: {
            state,
            mastery: state.mastery,
            masteredAt: state.masteredAt ? new Date(state.masteredAt) : null,
            updatedAt: at,
          },
        });
    }

    // A mistake whose skill is now mastered has been beaten.
    const mastered = ids.filter((id) => states.get(id)!.masteredAt);
    if (mastered.length > 0) {
      await db
        .update(notebookCards)
        .set({ beatenAt: at })
        .where(
          and(
            eq(notebookCards.userId, userId),
            inArray(notebookCards.skillId, mastered),
            sql`${notebookCards.beatenAt} is null`,
          ),
        );
    }
  }

  /** Adds corrections to the notebook; the same fix is never added twice. */
  async addCards(db: DbLike, userId: string, cards: readonly NewCardInput[], at: Date) {
    if (cards.length === 0) return;
    const review = newReviewState(at);
    await db
      .insert(notebookCards)
      .values(
        cards.map((c) => ({
          id: newId(),
          userId,
          correctionId: c.correctionId,
          skillId: c.skillId,
          category: c.category,
          original: c.original,
          corrected: c.corrected,
          fingerprint: fingerprint(c.corrected).slice(0, 600),
          explanation: c.explanation,
          explanationNative: c.explanationNative,
          review,
          dueAt: new Date(review.due),
          createdAt: at,
        })),
      )
      .onConflictDoNothing({ target: [notebookCards.userId, notebookCards.fingerprint] });
  }

  /** Saves facts the learner shared, keeping only the most recent ones. */
  async addMemories(
    db: DbLike,
    userId: string,
    sessionId: string,
    memories: readonly NewMemoryInput[],
    at: Date,
  ) {
    const clean = memories
      .map((m) => ({ ...m, text: m.text.trim().slice(0, 200) }))
      .filter((m) => m.text.length >= 3);
    if (clean.length === 0) return;
    await db
      .insert(coachMemories)
      .values(
        clean.map((m) => ({
          id: newId(),
          userId,
          text: m.text,
          kind: m.kind,
          fingerprint: fingerprint(m.text).slice(0, 200),
          sourceSessionId: sessionId,
          createdAt: at,
        })),
      )
      .onConflictDoNothing({ target: [coachMemories.userId, coachMemories.fingerprint] });
    const overflow = await db
      .select({ id: coachMemories.id })
      .from(coachMemories)
      .where(eq(coachMemories.userId, userId))
      .orderBy(desc(coachMemories.createdAt))
      .offset(MAX_MEMORIES);
    if (overflow.length > 0) {
      await db.delete(coachMemories).where(
        inArray(
          coachMemories.id,
          overflow.map((o) => o.id),
        ),
      );
    }
  }

  // ---- For the voice agent ----

  async coachContext(userId: string, scenarioId: string) {
    const { db, now } = this.deps;
    const [snapshot, memories] = await Promise.all([
      this.snapshot(userId),
      db
        .select({ text: coachMemories.text })
        .from(coachMemories)
        .where(eq(coachMemories.userId, userId))
        .orderBy(desc(coachMemories.createdAt))
        .limit(MEMORIES_IN_CONTEXT),
    ]);
    const scenario = findScenario(scenarioId);
    const focus = scenario ? focusForScenario(scenario, snapshot, now(), 2) : [];
    return {
      focusSkills: focus.map((s) => ({ title: s.title, tip: s.coachTip ?? null })),
      memories: memories.map((m) => m.text),
    };
  }

  // ---- Today's plan ----

  private async practiceTimes(userId: string) {
    const rows = await this.deps.db
      .select({ at: conversationSessions.startedAt })
      .from(conversationSessions)
      .where(
        and(
          eq(conversationSessions.userId, userId),
          eq(conversationSessions.status, 'completed'),
          isNotNull(conversationSessions.startedAt),
        ),
      )
      .orderBy(desc(conversationSessions.startedAt))
      .limit(400);
    return rows.map((r) => r.at!);
  }

  private async lastAssessment(userId: string) {
    const [a] = await this.deps.db
      .select()
      .from(assessments)
      .where(and(eq(assessments.userId, userId), eq(assessments.status, 'completed')))
      .orderBy(desc(assessments.completedAt))
      .limit(1);
    return a;
  }

  private async dueCount(userId: string): Promise<number> {
    const [{ count } = { count: 0 }] = await this.deps.db
      .select({ count: sql<number>`count(*)::int` })
      .from(notebookCards)
      .where(
        and(
          eq(notebookCards.userId, userId),
          lte(notebookCards.dueAt, this.deps.now()),
          sql`${notebookCards.beatenAt} is null`,
        ),
      );
    return count;
  }

  async today(userId: string): Promise<TodayPlan> {
    const { db, now } = this.deps;
    const at = now();
    const [snapshot, profile, last, reviewDue, recent] = await Promise.all([
      this.snapshot(userId),
      this.profile(db, userId),
      this.lastAssessment(userId),
      this.dueCount(userId),
      db
        .select({ scenarioId: conversationSessions.scenarioId, at: conversationSessions.createdAt })
        .from(conversationSessions)
        .where(
          and(
            eq(conversationSessions.userId, userId),
            inArray(conversationSessions.status, ['active', 'completed']),
            gt(conversationSessions.createdAt, new Date(at.getTime() - 14 * 86_400_000)),
          ),
        ),
    ]);

    const streak = await this.streak(userId, profile?.timezone);
    const plan = planToday({
      learner: snapshot,
      scenarios: SCENARIOS,
      recent,
      lastAssessmentAt: last?.completedAt ?? null,
      now: at,
    });
    const goal = snapshot.goal ? GOAL_PHRASES[snapshot.goal] : 'speaking with confidence';
    const why = plan.why;
    const reason =
      why.type === 'find_level'
        ? "Let's find your level first, so every conversation fits you. It takes about 5 minutes."
        : why.type === 'checkin_due'
          ? `It's been ${why.days} days since your last check-in. Let's see how much you've improved.`
          : why.type === 'recurring'
            ? `You've been working on "${why.skill.title}" lately, and this conversation gives you natural chances to get it right.`
            : why.type === 'goal' && why.skill
              ? `One of the most useful conversations for ${goal}. Today's focus: ${why.skill.title.toLowerCase()}.`
              : `A good conversation for ${goal}.`;

    return {
      action: plan.action,
      reason,
      focus: plan.focus.map((s) => ({ id: s.id, title: s.title })),
      reviewDue,
      streakDays: streak.days,
      streak,
      alternatives: plan.alternatives,
    };
  }

  // ---- Progress ----

  async progress(userId: string): Promise<Progress> {
    const { db, now } = this.deps;
    const at = now();
    const [snapshot, profile, history, totalsRow, beatenRow, ratings] = await Promise.all([
      this.snapshot(userId),
      this.profile(db, userId),
      db
        .select()
        .from(assessments)
        .where(and(eq(assessments.userId, userId), eq(assessments.status, 'completed')))
        .orderBy(asc(assessments.completedAt)),
      db
        .select({
          conversations: sql<number>`count(*)::int`,
          seconds: sql<number>`coalesce(sum(${conversationSessions.durationSeconds}), 0)::int`,
          words: sql<number>`coalesce(sum((${conversationSessions.stats}->>'learnerWords')::int), 0)::int`,
        })
        .from(conversationSessions)
        .where(
          and(
            eq(conversationSessions.userId, userId),
            eq(conversationSessions.status, 'completed'),
          ),
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(notebookCards)
        .where(and(eq(notebookCards.userId, userId), isNotNull(notebookCards.beatenAt))),
      db
        .select({ rating: conversationSessions.confidenceRating })
        .from(conversationSessions)
        .where(
          and(
            eq(conversationSessions.userId, userId),
            isNotNull(conversationSessions.confidenceRating),
          ),
        )
        .orderBy(desc(conversationSessions.createdAt))
        .limit(10),
    ]);

    const last = history[history.length - 1];
    const lastAt = last?.completedAt ?? null;
    const nextCheckin = lastAt
      ? new Date(lastAt.getTime() + CHECKIN_INTERVAL_DAYS * 86_400_000)
      : null;
    const avg = (xs: number[]) =>
      xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;
    const r = ratings.map((x) => x.rating!);

    const working = SKILLS.map((s) => ({ skill: s, state: snapshot.skills.get(s.id) }))
      .filter((x): x is { skill: (typeof SKILLS)[number]; state: SkillState } =>
        Boolean(x.state && x.state.evidenceCount > 0 && !x.state.masteredAt),
      )
      .sort(
        (a, b) =>
          goalWeight(b.skill, snapshot.goal) * (1 - b.state.mastery) -
          goalWeight(a.skill, snapshot.goal) * (1 - a.state.mastery),
      )
      .slice(0, 6)
      .map(({ skill, state }) => ({
        id: skill.id,
        title: skill.title,
        mastery: Math.round(state.mastery * 100) / 100,
      }));

    const streak = await this.streak(userId, profile?.timezone);
    const totals = totalsRow[0] ?? { conversations: 0, seconds: 0, words: 0 };
    return {
      score: profile?.score ?? null,
      cefrLevel: levelOf(profile),
      range:
        last?.rangeLow != null && last.rangeHigh != null ? [last.rangeLow, last.rangeHigh] : null,
      lastAssessedAt: lastAt?.toISOString() ?? null,
      nextCheckinAt: nextCheckin?.toISOString() ?? null,
      checkinDue: !!nextCheckin && nextCheckin <= at,
      subScores: (last?.subScores as Progress['subScores']) ?? null,
      scoreHistory: history
        .filter((h) => h.score != null && h.completedAt)
        .map((h) => ({ at: h.completedAt!.toISOString(), score: h.score! })),
      totals: {
        conversations: totals.conversations,
        minutes: Math.round(totals.seconds / 60),
        words: totals.words,
      },
      streakDays: streak.days,
      streak,
      mistakesBeaten: beatenRow[0]?.count ?? 0,
      skillsMastered: [...snapshot.skills.values()].filter((s) => s.masteredAt).length,
      confidence: { recent: avg(r.slice(0, 5)), earlier: avg(r.slice(5, 10)) },
      working,
      journey: buildJourney(snapshot, 6).map((w) => ({
        week: w.week,
        theme: w.theme.title,
        skills: w.skills.slice(0, 3).map((s) => s.title),
      })),
    };
  }

  // ---- Notebook ----

  private toCard(row: NotebookCardRow, at: Date): NotebookCard {
    return {
      id: row.id,
      category: row.category,
      original: row.original,
      corrected: row.corrected,
      explanation: row.explanation,
      explanationNative: row.explanationNative,
      dueAt: row.dueAt.toISOString(),
      beaten: !!row.beatenAt,
      createdAt: row.createdAt.toISOString(),
      intervals: previewIntervals(row.review, at),
    };
  }

  async notebook(userId: string): Promise<Notebook> {
    const { db, now } = this.deps;
    const at = now();
    const active = and(eq(notebookCards.userId, userId), sql`${notebookCards.beatenAt} is null`);
    const [due, dueCount, totals, next, recent] = await Promise.all([
      db
        .select()
        .from(notebookCards)
        .where(and(active, lte(notebookCards.dueAt, at)))
        .orderBy(asc(notebookCards.dueAt))
        .limit(20),
      this.dueCount(userId),
      db
        .select({
          total: sql<number>`count(*)::int`,
          beaten: sql<number>`count(${notebookCards.beatenAt})::int`,
        })
        .from(notebookCards)
        .where(eq(notebookCards.userId, userId)),
      db
        .select({ dueAt: notebookCards.dueAt })
        .from(notebookCards)
        .where(and(active, gt(notebookCards.dueAt, at)))
        .orderBy(asc(notebookCards.dueAt))
        .limit(1),
      db
        .select()
        .from(notebookCards)
        .where(eq(notebookCards.userId, userId))
        .orderBy(desc(notebookCards.createdAt))
        .limit(30),
    ]);
    return {
      due: due.map((c) => this.toCard(c, at)),
      dueCount,
      total: totals[0]?.total ?? 0,
      beaten: totals[0]?.beaten ?? 0,
      nextDueAt: next[0]?.dueAt.toISOString() ?? null,
      recent: recent.map((c) => this.toCard(c, at)),
    };
  }

  async reviewCard(userId: string, cardId: string, rating: ReviewRating): Promise<NotebookCard> {
    const { db, now } = this.deps;
    const at = now();
    return db.transaction(async (tx) => {
      const [card] = await tx
        .select()
        .from(notebookCards)
        .where(and(eq(notebookCards.id, cardId), eq(notebookCards.userId, userId)))
        .for('update');
      if (!card) throw new AppError('NOT_FOUND', 'Card not found');
      const next = review(card.review, rating, at);
      const [updated] = await tx
        .update(notebookCards)
        .set({
          review: next,
          dueAt: new Date(next.due),
          beatenAt: card.beatenAt ?? (isBeaten(next) ? at : null),
        })
        .where(eq(notebookCards.id, cardId))
        .returning();
      // Saying the better version correctly is light evidence (a drill), never negative.
      if (card.skillId && (rating === 'good' || rating === 'easy')) {
        await this.recordEvidence(
          tx,
          userId,
          null,
          [{ skillId: card.skillId, kind: 'drill_correct' }],
          at,
        );
      }
      return this.toCard(updated!, at);
    });
  }

  // ---- What my coach knows ----

  async memories(userId: string): Promise<Memory[]> {
    const rows = await this.deps.db
      .select()
      .from(coachMemories)
      .where(eq(coachMemories.userId, userId))
      .orderBy(desc(coachMemories.createdAt));
    return rows.map((m) => ({
      id: m.id,
      text: m.text,
      kind: m.kind,
      createdAt: m.createdAt.toISOString(),
    }));
  }

  async forget(userId: string, memoryId?: string): Promise<void> {
    await this.deps.db
      .delete(coachMemories)
      .where(
        memoryId
          ? and(eq(coachMemories.userId, userId), eq(coachMemories.id, memoryId))
          : eq(coachMemories.userId, userId),
      );
  }
}
