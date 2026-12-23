import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  primaryKey,
  real,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const userStatus = pgEnum('user_status', ['active', 'disabled', 'pending_deletion']);
export const authProvider = pgEnum('auth_provider', ['email', 'apple', 'google']);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    email: varchar('email', { length: 254 }).notNull(),
    status: userStatus('status').notNull().default('active'),
    deletionRequestedAt: timestamp('deletion_requested_at', { withTimezone: true }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex('users_email_key').on(sql`lower(${t.email})`)],
);

export const authIdentities = pgTable(
  'auth_identities',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: authProvider('provider').notNull(),
    subject: varchar('subject', { length: 255 }).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('auth_identities_provider_subject_key').on(t.provider, t.subject),
    index('auth_identities_user_idx').on(t.userId),
  ],
);

export const otpCodes = pgTable(
  'otp_codes',
  {
    id: uuid('id').primaryKey(),
    email: varchar('email', { length: 254 }).notNull(),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    attempts: smallint('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('otp_codes_email_created_idx').on(t.email, t.createdAt)],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    platform: varchar('platform', { length: 16 }),
    appVersion: varchar('app_version', { length: 32 }),
    deviceName: varchar('device_name', { length: 100 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('refresh_tokens_hash_key').on(t.tokenHash),
    index('refresh_tokens_family_idx').on(t.familyId),
    index('refresh_tokens_user_idx').on(t.userId),
  ],
);

export const learnerProfiles = pgTable('learner_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  displayName: varchar('display_name', { length: 60 }),
  nativeLanguage: varchar('native_language', { length: 16 }),
  ageBand: varchar('age_band', { length: 16 }),
  goal: varchar('goal', { length: 32 }),
  jobTitle: varchar('job_title', { length: 80 }),
  dailyMinutes: smallint('daily_minutes'),
  reminderTime: varchar('reminder_time', { length: 5 }),
  timezone: varchar('timezone', { length: 64 }),
  coach: varchar('coach', { length: 16 }).notNull().default('maya'),
  correctionStyle: varchar('correction_style', { length: 16 }).notNull().default('balanced'),
  cefrLevel: varchar('cefr_level', { length: 4 }),
  score: integer('score'),
  onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }),
  ...timestamps,
});

export const conversationStatus = pgEnum('conversation_status', [
  'created',
  'active',
  'completed',
  'failed',
  'abandoned',
]);
export const feedbackStatus = pgEnum('feedback_status', [
  'pending',
  'processing',
  'ready',
  'failed',
  'skipped',
]);
export const correctionCategory = pgEnum('correction_category', [
  'grammar',
  'vocabulary',
  'naturalness',
  'pronunciation',
  'fluency',
]);

export interface StoredTurn {
  role: 'coach' | 'learner';
  text: string;
  atMs: number;
  interrupted?: boolean;
}

export interface SessionStats {
  learnerTurns: number;
  learnerWords: number;
  wordsPerMinute: number | null;
}

/** One voice conversation. The transcript is stored inline (small: under ~50 KB for 15 minutes). */
export const conversationSessions = pgTable(
  'conversation_sessions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    scenarioId: varchar('scenario_id', { length: 64 }).notNull(),
    status: conversationStatus('status').notNull().default('created'),
    roomName: varchar('room_name', { length: 80 }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    durationSeconds: integer('duration_seconds'),
    endedReason: varchar('ended_reason', { length: 32 }),
    transcript: jsonb('transcript').$type<StoredTurn[]>(),
    stats: jsonb('stats').$type<SessionStats>(),
    feedbackStatus: feedbackStatus('feedback_status').notNull().default('pending'),
    praise: varchar('praise', { length: 600 }),
    /** The learner's own rating after the session, 1–5 ("How confident did you feel?"). */
    confidenceRating: smallint('confidence_rating'),
    hintsUsed: smallint('hints_used').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index('conversation_sessions_user_created_idx').on(t.userId, t.createdAt),
    index('conversation_sessions_status_idx').on(t.status, t.createdAt),
  ],
);

/** The fixes produced for a session (at most 3, ordered by usefulness). */
export const corrections = pgTable(
  'corrections',
  {
    id: uuid('id').primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => conversationSessions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    category: correctionCategory('category').notNull(),
    original: varchar('original', { length: 600 }).notNull(),
    corrected: varchar('corrected', { length: 600 }).notNull(),
    explanation: varchar('explanation', { length: 600 }).notNull(),
    explanationNative: varchar('explanation_native', { length: 800 }),
    /** The skill-graph node this mistake belongs to, when the analysis could tell. */
    skillId: varchar('skill_id', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('corrections_session_position_key').on(t.sessionId, t.position),
    index('corrections_user_created_idx').on(t.userId, t.createdAt),
  ],
);

// ---- Learning engine (Phase 2) ----

export const assessmentKind = pgEnum('assessment_kind', ['placement', 'checkin']);
export const assessmentStatus = pgEnum('assessment_status', ['active', 'completed', 'abandoned']);

export interface AssessmentAnswer {
  itemId: string;
  scoreFraction: number;
  /** Per-criterion CEFR levels from the scorer (null where it could not judge). */
  criteria: Record<string, string | null>;
  answer: string;
}

/** A placement test or check-in, run as a voice session. IRT state lives here between answers. */
export const assessments = pgTable(
  'assessments',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => conversationSessions.id, { onDelete: 'cascade' }),
    kind: assessmentKind('kind').notNull(),
    status: assessmentStatus('status').notNull().default('active'),
    selfRating: smallint('self_rating'),
    theta: real('theta').notNull(),
    variance: real('variance').notNull(),
    answers: jsonb('answers').$type<AssessmentAnswer[]>().notNull().default([]),
    currentItemId: varchar('current_item_id', { length: 64 }),
    /** Repeats requested for the current item (so a learner cannot loop forever). */
    repeats: smallint('repeats').notNull().default(0),
    score: integer('score'),
    cefrLevel: varchar('cefr_level', { length: 4 }),
    rangeLow: integer('range_low'),
    rangeHigh: integer('range_high'),
    subScores: jsonb('sub_scores').$type<Record<string, number | null>>(),
    beginner: boolean('beginner').notNull().default(false),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('assessments_session_key').on(t.sessionId),
    index('assessments_user_completed_idx').on(t.userId, t.completedAt),
    index('assessments_status_idx').on(t.status, t.createdAt),
  ],
);

export interface StoredSkillState {
  mastery: number;
  evidenceCount: number;
  correctDays: string[];
  lastEvidenceAt: string | null;
  lastIncorrectAt: string | null;
  masteredAt: string | null;
}

/** The learner model: one row per skill the learner has shown evidence for. */
export const learnerSkills = pgTable(
  'learner_skills',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    skillId: varchar('skill_id', { length: 64 }).notNull(),
    state: jsonb('state').$type<StoredSkillState>().notNull(),
    /** Copied out of state for queries and sorting. */
    mastery: real('mastery').notNull(),
    masteredAt: timestamp('mastered_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.skillId] })],
);

/** Every observation behind a mastery change, for audit and future re-calibration. */
export const skillEvidence = pgTable(
  'skill_evidence',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id').references(() => conversationSessions.id, {
      onDelete: 'set null',
    }),
    skillId: varchar('skill_id', { length: 64 }).notNull(),
    kind: varchar('kind', { length: 24 }).notNull(),
    quote: varchar('quote', { length: 400 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('skill_evidence_user_created_idx').on(t.userId, t.createdAt)],
);

export interface StoredReviewState {
  due: string;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: 'new' | 'learning' | 'review' | 'relearning';
  lastReview: string | null;
}

/** The notebook: the learner's own corrections, reviewed with spaced repetition. */
export const notebookCards = pgTable(
  'notebook_cards',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    correctionId: uuid('correction_id').references(() => corrections.id, {
      onDelete: 'set null',
    }),
    skillId: varchar('skill_id', { length: 64 }),
    category: varchar('category', { length: 24 }).notNull(),
    original: varchar('original', { length: 600 }).notNull(),
    corrected: varchar('corrected', { length: 600 }).notNull(),
    /** Normalised corrected text, so the same fix is not added twice. */
    fingerprint: varchar('fingerprint', { length: 600 }).notNull(),
    explanation: varchar('explanation', { length: 600 }).notNull(),
    explanationNative: varchar('explanation_native', { length: 800 }),
    review: jsonb('review').$type<StoredReviewState>().notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    beatenAt: timestamp('beaten_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('notebook_cards_user_due_idx').on(t.userId, t.dueAt),
    uniqueIndex('notebook_cards_user_fingerprint_key').on(t.userId, t.fingerprint),
  ],
);

export const memoryKind = pgEnum('memory_kind', [
  'personal',
  'work',
  'goal',
  'event',
  'preference',
]);

/** Facts the learner shared with the coach. Visible and deletable in "What my coach knows". */
export const coachMemories = pgTable(
  'coach_memories',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    text: varchar('text', { length: 200 }).notNull(),
    kind: memoryKind('kind').notNull(),
    fingerprint: varchar('fingerprint', { length: 200 }).notNull(),
    sourceSessionId: uuid('source_session_id').references(() => conversationSessions.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('coach_memories_user_created_idx').on(t.userId, t.createdAt),
    uniqueIndex('coach_memories_user_fingerprint_key').on(t.userId, t.fingerprint),
  ],
);

export type AssessmentRow = typeof assessments.$inferSelect;
export type NotebookCardRow = typeof notebookCards.$inferSelect;
export type ConversationSessionRow = typeof conversationSessions.$inferSelect;
export type CorrectionRow = typeof corrections.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type LearnerProfileRow = typeof learnerProfiles.$inferSelect;
export type RefreshTokenRow = typeof refreshTokens.$inferSelect;
