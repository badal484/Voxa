import { sql } from 'drizzle-orm';
import {
  index,
  integer,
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
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('corrections_session_position_key').on(t.sessionId, t.position),
    index('corrections_user_created_idx').on(t.userId, t.createdAt),
  ],
);

export type ConversationSessionRow = typeof conversationSessions.$inferSelect;
export type CorrectionRow = typeof corrections.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type LearnerProfileRow = typeof learnerProfiles.$inferSelect;
export type RefreshTokenRow = typeof refreshTokens.$inferSelect;
