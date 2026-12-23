import {
  buildJourney,
  findPlacementItem,
  itemDifficulty,
  MAX_ITEMS,
  placementResult,
  priorFromPrevious,
  priorFromSelfRating,
  scoreReadAloud,
  selectNextItem,
  stopReason,
  subScores,
  updateAbility,
  weeksToScore,
  type Ability,
  type Criterion,
} from '@voxa/learning-engine';
import {
  CEFR_LEVELS,
  findLanguage,
  pointsToLevel,
  type AgentContext,
  type AssessmentAnswerBody,
  type AssessmentAnswerResponse,
  type AssessmentDetail,
  type AssessmentItemView,
  type CefrLevel,
  type CreateAssessmentBody,
  type CreateAssessmentResponse,
  type SubScores,
} from '@voxa/shared';
import { and, desc, eq, lt } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import {
  assessments,
  learnerProfiles,
  type AssessmentAnswer,
  type AssessmentRow,
} from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import type { ConversationsService } from '../conversations/conversations.service.js';
import type { DbLike, LearningService } from '../learning/learning.service.js';
import { fallbackScore, looksLikeRepeatRequest, type AnswerScore } from './scorer.js';

/** A learner may ask to hear each question again at most this many times. */
const MAX_REPEATS = 2;
/** With fewer answers than this, an interrupted test gives no result. */
const MIN_ANSWERS_FOR_RESULT = 3;

const CRITERION_LABELS: Record<Criterion, string> = {
  range: 'Range of words and grammar',
  accuracy: 'Grammar accuracy',
  fluency: 'Speaking smoothly',
  coherence: 'Organising your ideas',
  pronunciation: 'Clear pronunciation',
};

function view(row: Pick<AssessmentRow, 'currentItemId' | 'answers'>): AssessmentItemView | null {
  const item = row.currentItemId ? findPlacementItem(row.currentItemId) : undefined;
  if (!item) return null;
  return {
    id: item.id,
    kind: item.kind,
    prompt: item.prompt,
    display: item.display ?? null,
    index: row.answers.length + 1,
    total: MAX_ITEMS,
  };
}

const abilityOf = (row: AssessmentRow): Ability => ({ theta: row.theta, variance: row.variance });

export class AssessmentsService {
  constructor(
    private readonly deps: Pick<Deps, 'db' | 'now' | 'logger' | 'answerScorer'>,
    /** Null in the worker, which only closes stale tests. */
    private readonly conversations: Pick<ConversationsService, 'openSession'> | null,
    private readonly learning: LearningService,
  ) {}

  private async lastCompleted(userId: string, before?: Date) {
    const [a] = await this.deps.db
      .select()
      .from(assessments)
      .where(
        and(
          eq(assessments.userId, userId),
          eq(assessments.status, 'completed'),
          ...(before ? [lt(assessments.completedAt, before)] : []),
        ),
      )
      .orderBy(desc(assessments.completedAt))
      .limit(1);
    return a;
  }

  /** Starts a placement test or check-in as a voice session with the coach. */
  async create(userId: string, body: CreateAssessmentBody): Promise<CreateAssessmentResponse> {
    const previous = await this.lastCompleted(userId);
    // A check-in needs a level to check against; without one it is a placement.
    const kind = body.kind === 'checkin' && previous ? 'checkin' : 'placement';
    const prior =
      kind === 'checkin' && previous
        ? priorFromPrevious(abilityOf(previous))
        : priorFromSelfRating(body.selfRating);
    const exclude = new Set(
      kind === 'checkin' ? ['warm_name', ...(previous?.answers ?? []).map((a) => a.itemId)] : [],
    );
    const first = selectNextItem(prior, [], { exclude });
    if (!first) throw new AppError('INTERNAL', 'No assessment items available');

    if (!this.conversations) throw new Error('AssessmentsService cannot start sessions here');
    const session = await this.conversations.openSession(userId, kind);
    const id = newId();
    await this.deps.db.insert(assessments).values({
      id,
      userId,
      sessionId: session.sessionId,
      kind,
      selfRating: body.selfRating ?? null,
      theta: prior.theta,
      variance: prior.variance,
      answers: [],
      currentItemId: first.id,
      createdAt: this.deps.now(),
    });
    return { ...session, assessmentId: id };
  }

  /** For the agent: the test running in this session, if any. */
  async contextFor(sessionId: string): Promise<AgentContext['assessment']> {
    const [row] = await this.deps.db
      .select()
      .from(assessments)
      .where(and(eq(assessments.sessionId, sessionId), eq(assessments.status, 'active')));
    const item = row ? view(row) : null;
    return row && item ? { id: row.id, kind: row.kind, item } : null;
  }

  private async scoreAnswer(
    row: AssessmentRow,
    itemId: string,
    answer: string,
  ): Promise<AnswerScore> {
    const item = findPlacementItem(itemId)!;
    if (item.kind === 'read_aloud' && item.display) {
      return {
        intent: answer.trim() ? 'answer' : 'no_attempt',
        score: scoreReadAloud(item.display, answer),
        range: null,
        accuracy: null,
        fluency: null,
        coherence: null,
      };
    }
    if (!answer.trim()) return fallbackScore(item, '');
    const [profile] = await this.deps.db
      .select({ nativeLanguage: learnerProfiles.nativeLanguage })
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, row.userId));
    const language = profile?.nativeLanguage ? findLanguage(profile.nativeLanguage) : undefined;
    try {
      return await this.deps.answerScorer.score({
        item,
        answer,
        nativeLanguageName: language?.english ?? null,
      });
    } catch (err) {
      // Keep the test going: a rough score now beats a learner stuck mid-test.
      this.deps.logger.warn({ err, assessmentId: row.id }, 'answer scoring failed; using fallback');
      return fallbackScore(item, answer);
    }
  }

  /** The agent sends each answer; the response says what to ask next. Safe to retry. */
  async answer(
    assessmentId: string,
    body: AssessmentAnswerBody,
  ): Promise<AssessmentAnswerResponse> {
    const { db } = this.deps;
    const [row] = await db.select().from(assessments).where(eq(assessments.id, assessmentId));
    if (!row) throw new AppError('NOT_FOUND', 'Assessment not found');
    if (row.status !== 'active' || body.itemId !== row.currentItemId) return this.state(row);

    if (looksLikeRepeatRequest(body.answer) && row.repeats < MAX_REPEATS) {
      await db
        .update(assessments)
        .set({ repeats: row.repeats + 1 })
        .where(and(eq(assessments.id, row.id), eq(assessments.currentItemId, body.itemId)));
      return { status: 'repeat', item: view(row), result: null, beginner: false };
    }

    const scored = await this.scoreAnswer(row, body.itemId, body.answer);
    if (scored.intent === 'repeat_request' && row.repeats < MAX_REPEATS) {
      await db
        .update(assessments)
        .set({ repeats: row.repeats + 1 })
        .where(and(eq(assessments.id, row.id), eq(assessments.currentItemId, body.itemId)));
      return { status: 'repeat', item: view(row), result: null, beginner: false };
    }
    const fraction =
      scored.intent === 'answer'
        ? Math.min(1, Math.max(0, scored.score))
        : scored.intent === 'other_language'
          ? 0.1
          : 0;

    return db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(assessments)
        .where(eq(assessments.id, assessmentId))
        .for('update');
      // Another request moved on while we were scoring: report where things are now.
      if (!current || current.status !== 'active' || current.currentItemId !== body.itemId)
        return this.state(current ?? row);

      const item = findPlacementItem(body.itemId)!;
      const answers: AssessmentAnswer[] = [
        ...current.answers,
        {
          itemId: item.id,
          scoreFraction: fraction,
          criteria: {
            range: scored.range,
            accuracy: scored.accuracy,
            fluency: scored.fluency,
            coherence: scored.coherence,
          },
          answer: body.answer.slice(0, 2000),
        },
      ];
      const ability = updateAbility(abilityOf(current), itemDifficulty(item), fraction);
      const reason = stopReason(ability, answers);
      const previous =
        current.kind === 'checkin' ? await this.lastCompleted(current.userId) : undefined;
      const exclude = new Set(
        current.kind === 'checkin'
          ? ['warm_name', ...(previous?.answers ?? []).map((a) => a.itemId)]
          : [],
      );
      const next = reason ? null : selectNextItem(ability, answers, { exclude });

      if (!next) {
        const done = await this.finish(tx, current, ability, answers, reason === 'beginner');
        return {
          status: 'done' as const,
          item: null,
          result: { score: done.score, cefrLevel: done.cefrLevel },
          beginner: reason === 'beginner',
        };
      }
      const [updated] = await tx
        .update(assessments)
        .set({
          theta: ability.theta,
          variance: ability.variance,
          answers,
          currentItemId: next.id,
          repeats: 0,
        })
        .where(eq(assessments.id, current.id))
        .returning();
      return { status: 'next' as const, item: view(updated!), result: null, beginner: false };
    });
  }

  private state(row: AssessmentRow): AssessmentAnswerResponse {
    if (row.status === 'active')
      return { status: 'next', item: view(row), result: null, beginner: false };
    return {
      status: 'done',
      item: null,
      result:
        row.score != null && row.cefrLevel
          ? { score: row.score, cefrLevel: row.cefrLevel as CefrLevel }
          : null,
      beginner: row.beginner,
    };
  }

  /** Writes the result to the assessment and to the learner's profile. */
  private async finish(
    db: DbLike,
    row: AssessmentRow,
    ability: Ability,
    answers: AssessmentAnswer[],
    beginner: boolean,
  ) {
    const result = placementResult(ability);
    const cefrLevel: CefrLevel = beginner ? 'A1' : result.cefrLevel;
    const scores = subScores(
      answers.map((a) => a.criteria as Partial<Record<Criterion, CefrLevel | null>>),
    );
    const at = this.deps.now();
    await db
      .update(assessments)
      .set({
        status: 'completed',
        theta: ability.theta,
        variance: ability.variance,
        answers,
        currentItemId: null,
        score: result.score,
        cefrLevel,
        rangeLow: result.range[0],
        rangeHigh: result.range[1],
        subScores: scores,
        beginner,
        completedAt: at,
      })
      .where(eq(assessments.id, row.id));
    await db
      .update(learnerProfiles)
      .set({ score: result.score, cefrLevel })
      .where(eq(learnerProfiles.userId, row.userId));
    this.deps.logger.info(
      { assessmentId: row.id, kind: row.kind, score: result.score, items: answers.length },
      'assessment completed',
    );
    return { score: result.score, cefrLevel };
  }

  /** The session ended (learner hung up, agent left): finish with what we have, or abandon. */
  async onSessionEnded(sessionId: string): Promise<void> {
    const { db } = this.deps;
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(assessments)
        .where(and(eq(assessments.sessionId, sessionId), eq(assessments.status, 'active')))
        .for('update');
      if (!row) return;
      if (row.answers.length >= MIN_ANSWERS_FOR_RESULT) {
        const prior = { theta: row.theta, variance: row.variance };
        const beginner = stopReason(prior, row.answers) === 'beginner';
        await this.finish(tx, row, prior, row.answers, beginner);
      } else {
        await tx
          .update(assessments)
          .set({ status: 'abandoned', currentItemId: null })
          .where(eq(assessments.id, row.id));
      }
    });
  }

  async get(userId: string, id: string): Promise<AssessmentDetail> {
    const { db } = this.deps;
    const [row] = await db
      .select()
      .from(assessments)
      .where(and(eq(assessments.id, id), eq(assessments.userId, userId)));
    if (!row) throw new AppError('NOT_FOUND', 'Assessment not found');
    const [profile] = await db
      .select()
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, userId));

    const done = row.status === 'completed' && row.score != null && row.cefrLevel;
    const scores = (row.subScores ?? null) as SubScores | null;
    const rated = scores
      ? (Object.entries(scores) as Array<[Criterion, number | null]>).filter(
          (e): e is [Criterion, number] => e[1] != null,
        )
      : [];
    const sorted = [...rated].sort((a, b) => b[1] - a[1]);
    const strengths = sorted.slice(0, 2).map(([c]) => CRITERION_LABELS[c]);
    const focus = sorted
      .slice(-2)
      .reverse()
      .filter(([c]) => !strengths.includes(CRITERION_LABELS[c]))
      .map(([c]) => CRITERION_LABELS[c]);
    if (done) {
      const snapshot = await this.learning.snapshot(userId);
      const firstTheme = buildJourney(snapshot, 1)[0];
      if (firstTheme) focus.push(firstTheme.theme.title);
    }

    let plan: AssessmentDetail['plan'] = null;
    if (done) {
      const level = row.cefrLevel as CefrLevel;
      const next = CEFR_LEVELS[CEFR_LEVELS.indexOf(level) + 1];
      if (next) {
        const targetScore = row.score! + pointsToLevel(row.score!, next);
        const dailyMinutes = profile?.dailyMinutes ?? 10;
        plan = {
          targetLevel: next,
          targetScore,
          weeks: Math.max(1, weeksToScore(row.score!, targetScore, dailyMinutes)),
          dailyMinutes,
        };
      }
    }
    const previous = row.completedAt
      ? await this.lastCompleted(userId, row.completedAt)
      : undefined;

    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      score: row.score,
      cefrLevel: (row.cefrLevel as CefrLevel | null) ?? null,
      range: row.rangeLow != null && row.rangeHigh != null ? [row.rangeLow, row.rangeHigh] : null,
      previousScore: previous?.score ?? null,
      subScores: scores,
      strengths,
      focus,
      plan,
      beginner: row.beginner,
      completedAt: row.completedAt?.toISOString() ?? null,
    };
  }

  /** Maintenance: tests left open by a lost agent. */
  async closeStale(olderThan: Date): Promise<number> {
    const rows = await this.deps.db
      .select({ sessionId: assessments.sessionId })
      .from(assessments)
      .where(and(eq(assessments.status, 'active'), lt(assessments.createdAt, olderThan)));
    for (const r of rows) await this.onSessionEnded(r.sessionId);
    return rows.length;
  }
}
