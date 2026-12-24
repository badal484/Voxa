import { z } from 'zod';
import { cefrLevelSchema } from './cefr.js';
import { createConversationResponseSchema } from './conversation.js';

// ---- Assessments: placement (first) and check-ins (every 14 days) ----

export const ASSESSMENT_KINDS = ['placement', 'checkin'] as const;
export const assessmentKindSchema = z.enum(ASSESSMENT_KINDS);
export type AssessmentKind = z.infer<typeof assessmentKindSchema>;

/** POST /v1/assessments. selfRating: 1 "I know a few words" … 5 "comfortable, want polish". */
export const createAssessmentBodySchema = z
  .object({ kind: assessmentKindSchema, selfRating: z.number().int().min(1).max(5).optional() })
  .strict();
export type CreateAssessmentBody = z.infer<typeof createAssessmentBodySchema>;

export const createAssessmentResponseSchema = createConversationResponseSchema.extend({
  assessmentId: z.string(),
});
export type CreateAssessmentResponse = z.infer<typeof createAssessmentResponseSchema>;

export const assessmentItemViewSchema = z.object({
  id: z.string(),
  kind: z.string(),
  /** What the coach says. */
  prompt: z.string(),
  /** Text to show on screen (a sentence to read aloud), if any. */
  display: z.string().nullable(),
  /** 1-based position and the most items the test can have. */
  index: z.number().int(),
  total: z.number().int(),
});
export type AssessmentItemView = z.infer<typeof assessmentItemViewSchema>;

export const SUB_SCORE_KEYS = [
  'range',
  'accuracy',
  'fluency',
  'coherence',
  'pronunciation',
] as const;
export const subScoresSchema = z.record(z.enum(SUB_SCORE_KEYS), z.number().int().nullable());
export type SubScores = z.infer<typeof subScoresSchema>;

export const assessmentDetailSchema = z.object({
  id: z.string(),
  kind: assessmentKindSchema,
  status: z.enum(['active', 'completed', 'abandoned']),
  score: z.number().int().nullable(),
  cefrLevel: cefrLevelSchema.nullable(),
  range: z.tuple([z.number().int(), z.number().int()]).nullable(),
  previousScore: z.number().int().nullable(),
  subScores: subScoresSchema.nullable(),
  /** Learner-facing phrases. */
  strengths: z.array(z.string()),
  focus: z.array(z.string()),
  plan: z
    .object({
      targetLevel: cefrLevelSchema,
      targetScore: z.number().int(),
      weeks: z.number().int(),
      dailyMinutes: z.number().int(),
    })
    .nullable(),
  /** True when the learner is starting from the very beginning (guided mode). */
  beginner: z.boolean(),
  completedAt: z.string().nullable(),
});
export type AssessmentDetail = z.infer<typeof assessmentDetailSchema>;

/** Internal: the agent sends each spoken answer and gets the next item. */
export const assessmentAnswerBodySchema = z
  .object({ itemId: z.string().max(64), answer: z.string().max(4000) })
  .strict();
export type AssessmentAnswerBody = z.infer<typeof assessmentAnswerBodySchema>;

export const assessmentAnswerResponseSchema = z.object({
  status: z.enum(['next', 'repeat', 'done']),
  item: assessmentItemViewSchema.nullable(),
  result: z.object({ score: z.number().int(), cefrLevel: cefrLevelSchema }).nullable(),
  beginner: z.boolean(),
});
export type AssessmentAnswerResponse = z.infer<typeof assessmentAnswerResponseSchema>;

// ---- Streak ----

/** Something to tell the learner once (the app remembers the id). */
export const streakEventSchema = z.discriminatedUnion('type', [
  /** Freezes covered the last `days` missed days. */
  z.object({ type: z.literal('frozen'), id: z.string(), days: z.number().int() }),
  /** The streak ended: it was `previous` days; the learner was away `daysAway` days. */
  z.object({
    type: z.literal('lost'),
    id: z.string(),
    previous: z.number().int(),
    daysAway: z.number().int(),
  }),
]);
export type StreakEvent = z.infer<typeof streakEventSchema>;

export const streakSchema = z.object({
  days: z.number().int(),
  best: z.number().int(),
  practisedToday: z.boolean(),
  freezesLeft: z.number().int(),
  freezesPerMonth: z.number().int(),
  event: streakEventSchema.nullable(),
});
export type Streak = z.infer<typeof streakSchema>;

// ---- Today's plan ----

export const todayPlanSchema = z.object({
  action: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('placement') }),
    z.object({ kind: z.literal('checkin') }),
    z.object({ kind: z.literal('conversation'), scenarioId: z.string() }),
  ]),
  /** Why the coach chose this, one sentence. */
  reason: z.string(),
  focus: z.array(z.object({ id: z.string(), title: z.string() })),
  reviewDue: z.number().int(),
  streakDays: z.number().int(),
  streak: streakSchema,
  alternatives: z.array(z.string()),
});
export type TodayPlan = z.infer<typeof todayPlanSchema>;

// ---- Notebook (spaced review of the learner's own corrections) ----

export const REVIEW_RATINGS = ['again', 'hard', 'good', 'easy'] as const;
export const reviewBodySchema = z.object({ rating: z.enum(REVIEW_RATINGS) }).strict();
export type ReviewBody = z.infer<typeof reviewBodySchema>;

export const notebookCardSchema = z.object({
  id: z.string(),
  category: z.string(),
  original: z.string(),
  corrected: z.string(),
  explanation: z.string(),
  explanationNative: z.string().nullable(),
  dueAt: z.string(),
  beaten: z.boolean(),
  createdAt: z.string(),
  /** When each rating would bring the card back (ISO times). */
  intervals: z.record(z.enum(REVIEW_RATINGS), z.string()),
});
export type NotebookCard = z.infer<typeof notebookCardSchema>;

export const notebookSchema = z.object({
  due: z.array(notebookCardSchema),
  dueCount: z.number().int(),
  total: z.number().int(),
  beaten: z.number().int(),
  nextDueAt: z.string().nullable(),
  recent: z.array(notebookCardSchema),
});
export type Notebook = z.infer<typeof notebookSchema>;

// ---- Progress ----

export const progressSchema = z.object({
  score: z.number().int().nullable(),
  cefrLevel: cefrLevelSchema.nullable(),
  range: z.tuple([z.number().int(), z.number().int()]).nullable(),
  lastAssessedAt: z.string().nullable(),
  nextCheckinAt: z.string().nullable(),
  checkinDue: z.boolean(),
  subScores: subScoresSchema.nullable(),
  scoreHistory: z.array(z.object({ at: z.string(), score: z.number().int() })),
  totals: z.object({
    conversations: z.number().int(),
    minutes: z.number().int(),
    words: z.number().int(),
  }),
  streakDays: z.number().int(),
  streak: streakSchema,
  mistakesBeaten: z.number().int(),
  skillsMastered: z.number().int(),
  /** Average self-rated confidence (1–5) over the last sessions, and the one before that. */
  confidence: z.object({ recent: z.number().nullable(), earlier: z.number().nullable() }),
  working: z.array(z.object({ id: z.string(), title: z.string(), mastery: z.number() })),
  journey: z.array(
    z.object({ week: z.number().int(), theme: z.string(), skills: z.array(z.string()) }),
  ),
});
export type Progress = z.infer<typeof progressSchema>;

// ---- Coach memory ("What my coach knows") ----

export const MEMORY_KINDS = ['personal', 'work', 'goal', 'event', 'preference'] as const;
export const memorySchema = z.object({
  id: z.string(),
  text: z.string(),
  kind: z.enum(MEMORY_KINDS),
  createdAt: z.string(),
});
export type Memory = z.infer<typeof memorySchema>;

// ---- After a session ----

export const rateSessionBodySchema = z
  .object({ confidence: z.number().int().min(1).max(5) })
  .strict();

// ---- In-call hints (LiveKit RPC from the app to the agent) ----

export const HINT_RPC_METHOD = 'voxa.hint';
export const hintResponseSchema = z.object({ suggestions: z.array(z.string()).max(3) });
export type HintResponse = z.infer<typeof hintResponseSchema>;

/** Participant attribute the agent sets during an assessment (JSON of AssessmentItemView). */
export const ASSESSMENT_ATTRIBUTE = 'voxa.assessment';
