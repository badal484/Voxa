import type { WordInfo } from '@voxa/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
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
export const conversationMode = pgEnum('conversation_mode', ['voice', 'text']);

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
  /** The learner's share of all words spoken, 0–100 (missing on older sessions). */
  talkShare?: number | null;
}

/** One conversation (voice, or text chat as a fallback). The transcript is stored inline (small: under ~50 KB for 15 minutes). */
export const conversationSessions = pgTable(
  'conversation_sessions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    scenarioId: varchar('scenario_id', { length: 64 }).notNull(),
    mode: conversationMode('mode').notNull().default('voice'),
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
    /** The longest this session may run (plan allowance left at start, capped by config). */
    maxMinutes: smallint('max_minutes'),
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

// ─── Billing ────────────────────────────────────────────────────────────────

/** One store subscription, mirrored from RevenueCat (webhooks and the REST API). */
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    store: varchar('store', { length: 16 }).notNull(),
    productId: varchar('product_id', { length: 200 }).notNull(),
    /** RevenueCat entitlement it unlocks: `pro` or `premium`. */
    plan: varchar('plan', { length: 16 }).notNull(),
    /** trial | active | cancelled_active | billing_issue | paused | expired */
    status: varchar('status', { length: 20 }).notNull(),
    periodType: varchar('period_type', { length: 16 }),
    originalTransactionId: varchar('original_transaction_id', { length: 200 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    willRenew: boolean('will_renew').notNull().default(true),
    environment: varchar('environment', { length: 16 }).notNull().default('PRODUCTION'),
    /** Time of the newest store event applied; older events arriving late are ignored. */
    lastEventAt: timestamp('last_event_at', { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('subscriptions_store_txn_key').on(t.store, t.originalTransactionId),
    index('subscriptions_user_idx').on(t.userId),
  ],
);

/** Every webhook delivery, for deduplication and support (who sent what, when). */
export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: varchar('id', { length: 220 }).primaryKey(),
    source: varchar('source', { length: 32 }).notNull(),
    type: varchar('type', { length: 64 }).notNull(),
    userId: uuid('user_id'),
    payload: jsonb('payload').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    error: varchar('error', { length: 500 }),
  },
  (t) => [index('webhook_events_user_idx').on(t.userId, t.receivedAt)],
);

export const grantReason = pgEnum('grant_reason', [
  'promo',
  'support',
  'scholarship',
  'referral',
  'offer',
  'b2b',
]);

/** Free paid-plan access without a store purchase. */
export const entitlementGrants = pgTable(
  'entitlement_grants',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    plan: varchar('plan', { length: 16 }).notNull(),
    reason: grantReason('reason').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    grantedByAdminId: uuid('granted_by_admin_id'),
    sourceRef: varchar('source_ref', { length: 100 }),
    note: varchar('note', { length: 300 }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('entitlement_grants_user_idx').on(t.userId, t.expiresAt)],
);

/** Codes redeemed in the app for free access (partners, influencers, scholarships, support). */
export const promoCodes = pgTable(
  'promo_codes',
  {
    id: uuid('id').primaryKey(),
    code: varchar('code', { length: 40 }).notNull(),
    plan: varchar('plan', { length: 16 }).notNull(),
    days: smallint('days').notNull(),
    maxRedemptions: integer('max_redemptions'),
    redemptionCount: integer('redemption_count').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    partner: varchar('partner', { length: 100 }),
    active: boolean('active').notNull().default(true),
    createdByAdminId: uuid('created_by_admin_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('promo_codes_code_key').on(t.code)],
);

export const promoRedemptions = pgTable(
  'promo_redemptions',
  {
    id: uuid('id').primaryKey(),
    codeId: uuid('code_id')
      .notNull()
      .references(() => promoCodes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('promo_redemptions_code_user_key').on(t.codeId, t.userId)],
);

// ─── Notifications ──────────────────────────────────────────────────────────

/** Push tokens; one learner can have several devices. */
export const deviceTokens = pgTable(
  'device_tokens',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: varchar('platform', { length: 16 }).notNull(),
    token: varchar('token', { length: 4096 }).notNull(),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    appVersion: varchar('app_version', { length: 32 }),
    locale: varchar('locale', { length: 35 }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    /** Set when the push provider says the token is dead (app uninstalled). */
    invalidAt: timestamp('invalid_at', { withTimezone: true }),
    /** The app schedules the daily reminder on the phone itself, so the server doesn't send it. */
    localReminders: boolean('local_reminders').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('device_tokens_hash_key').on(t.tokenHash),
    index('device_tokens_user_idx').on(t.userId),
  ],
);

export interface StoredCategoryPreference {
  push: boolean;
  email: boolean;
}

export const notificationPreferences = pgTable('notification_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  categories: jsonb('categories').$type<Record<string, StoredCategoryPreference>>().notNull(),
  quietStart: varchar('quiet_start', { length: 5 }).notNull().default('22:00'),
  quietEnd: varchar('quiet_end', { length: 5 }).notNull().default('08:00'),
  reminderTime: varchar('reminder_time', { length: 5 }),
  marketingConsent: boolean('marketing_consent').notNull().default(false),
  marketingConsentAt: timestamp('marketing_consent_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Every message considered for a learner, sent or not: the inbox, the delivery log and the
 * frequency caps all read this table. `dedupeKey` stops the same message going out twice.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    category: varchar('category', { length: 16 }).notNull(),
    templateKey: varchar('template_key', { length: 64 }).notNull(),
    campaignId: uuid('campaign_id'),
    dedupeKey: varchar('dedupe_key', { length: 160 }).notNull(),
    title: varchar('title', { length: 120 }).notNull(),
    body: varchar('body', { length: 400 }).notNull(),
    deepLink: varchar('deep_link', { length: 200 }),
    /** sent | suppressed | failed | queued */
    status: varchar('status', { length: 16 }).notNull(),
    suppressedReason: varchar('suppressed_reason', { length: 32 }),
    pushed: boolean('pushed').notNull().default(false),
    inInbox: boolean('in_inbox').notNull().default(true),
    readAt: timestamp('read_at', { withTimezone: true }),
    openedAt: timestamp('opened_at', { withTimezone: true }),
    error: varchar('error', { length: 300 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('notifications_user_dedupe_key').on(t.userId, t.dedupeKey),
    index('notifications_user_created_idx').on(t.userId, t.createdAt),
    index('notifications_campaign_idx').on(t.campaignId),
  ],
);

export interface StoredCampaignStats {
  targeted: number;
  sent: number;
  suppressed: number;
  failed: number;
}

/** A message sent by the team to a segment, with four-eyes approval for large audiences. */
export const campaigns = pgTable(
  'campaigns',
  {
    id: uuid('id').primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    category: varchar('category', { length: 16 }).notNull(),
    segment: jsonb('segment').$type<Record<string, unknown>>().notNull(),
    title: varchar('title', { length: 120 }).notNull(),
    body: varchar('body', { length: 400 }).notNull(),
    deepLink: varchar('deep_link', { length: 200 }),
    /** draft | pending_approval | approved | sending | paused | done | cancelled */
    status: varchar('status', { length: 20 }).notNull().default('draft'),
    audienceSize: integer('audience_size'),
    createdByAdminId: uuid('created_by_admin_id').notNull(),
    approvedByAdminId: uuid('approved_by_admin_id'),
    testSentAt: timestamp('test_sent_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    stats: jsonb('stats').$type<StoredCampaignStats>(),
    ...timestamps,
  },
  (t) => [index('campaigns_status_idx').on(t.status, t.createdAt)],
);

// ─── Offers ─────────────────────────────────────────────────────────────────

export const offers = pgTable(
  'offers',
  {
    id: uuid('id').primaryKey(),
    key: varchar('key', { length: 64 }).notNull(),
    type: varchar('type', { length: 20 }).notNull(),
    title: varchar('title', { length: 120 }).notNull(),
    label: varchar('label', { length: 120 }).notNull(),
    storeMapping: jsonb('store_mapping').$type<Record<string, unknown>>().notNull(),
    rules: jsonb('rules').$type<Record<string, unknown>>().notNull(),
    /** For the four-eyes rule (more than 50% needs a second approver). */
    discountPercent: smallint('discount_percent').notNull().default(0),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    userValidityHours: smallint('user_validity_hours'),
    maxRedemptions: integer('max_redemptions'),
    redemptionCount: integer('redemption_count').notNull().default(0),
    priority: smallint('priority').notNull().default(0),
    /** draft | pending_approval | active | paused | ended */
    status: varchar('status', { length: 20 }).notNull().default('draft'),
    createdByAdminId: uuid('created_by_admin_id').notNull(),
    approvedByAdminId: uuid('approved_by_admin_id'),
    ...timestamps,
  },
  (t) => [uniqueIndex('offers_key_key').on(t.key), index('offers_status_idx').on(t.status)],
);

export const userOffers = pgTable(
  'user_offers',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    /** available | shown | redeemed | expired | revoked */
    status: varchar('status', { length: 16 }).notNull(),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull(),
    shownAt: timestamp('shown_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    redeemedAt: timestamp('redeemed_at', { withTimezone: true }),
    platform: varchar('platform', { length: 16 }),
  },
  (t) => [
    index('user_offers_user_idx').on(t.userId, t.status),
    index('user_offers_offer_idx').on(t.offerId),
  ],
);

// ─── Admin ──────────────────────────────────────────────────────────────────

export const adminUsers = pgTable(
  'admin_users',
  {
    id: uuid('id').primaryKey(),
    email: varchar('email', { length: 254 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    role: varchar('role', { length: 32 }).notNull(),
    /** active | disabled */
    status: varchar('status', { length: 16 }).notNull().default('active'),
    /** Authenticator secret, encrypted with ADMIN_ENCRYPTION_KEY. */
    totpSecret: varchar('totp_secret', { length: 200 }),
    totpEnabledAt: timestamp('totp_enabled_at', { withTimezone: true }),
    /** Last accepted TOTP time step, so a code cannot be replayed. */
    totpLastStep: bigint('totp_last_step', { mode: 'number' }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdByAdminId: uuid('created_by_admin_id'),
    ...timestamps,
  },
  (t) => [uniqueIndex('admin_users_email_key').on(sql`lower(${t.email})`)],
);

export const adminSessions = pgTable(
  'admin_sessions',
  {
    id: uuid('id').primaryKey(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    /** pending_totp until the authenticator code is checked. */
    stage: varchar('stage', { length: 16 }).notNull(),
    ip: varchar('ip', { length: 64 }),
    userAgent: varchar('user_agent', { length: 300 }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('admin_sessions_token_key').on(t.tokenHash),
    index('admin_sessions_admin_idx').on(t.adminId),
  ],
);

/** Append-only (a trigger rejects UPDATE and DELETE): who did what, when, before and after. */
export const adminAuditLog = pgTable(
  'admin_audit_log',
  {
    id: uuid('id').primaryKey(),
    adminId: uuid('admin_id').references(() => adminUsers.id),
    action: varchar('action', { length: 80 }).notNull(),
    targetType: varchar('target_type', { length: 40 }),
    targetId: varchar('target_id', { length: 80 }),
    before: jsonb('before'),
    after: jsonb('after'),
    reason: varchar('reason', { length: 500 }),
    ip: varchar('ip', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('admin_audit_log_created_idx').on(t.createdAt),
    index('admin_audit_log_target_idx').on(t.targetType, t.targetId),
    index('admin_audit_log_admin_idx').on(t.adminId, t.createdAt),
  ],
);

export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type OfferRow = typeof offers.$inferSelect;
export type CampaignRow = typeof campaigns.$inferSelect;
export type AdminUserRow = typeof adminUsers.$inferSelect;

export type AssessmentRow = typeof assessments.$inferSelect;
export type NotebookCardRow = typeof notebookCards.$inferSelect;
// ─── Support ────────────────────────────────────────────────────────────────

export const supportCategory = pgEnum('support_category', [
  'question',
  'technical',
  'billing',
  'account',
  'feedback',
  'report_reply',
]);
export const supportStatus = pgEnum('support_status', ['open', 'waiting', 'resolved']);
export const supportPriority = pgEnum('support_priority', ['low', 'normal', 'high', 'urgent']);
export const supportAuthor = pgEnum('support_author', ['learner', 'team', 'note']);

/** A learner's request for help: one thread with the team. Deleted with the account. */
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').primaryKey(),
    /** Short number to quote ("request #1042"). */
    number: integer('number').notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    category: supportCategory('category').notNull(),
    status: supportStatus('status').notNull().default('open'),
    priority: supportPriority('priority').notNull().default('normal'),
    subject: varchar('subject', { length: 120 }).notNull(),
    assigneeId: uuid('assignee_id').references(() => adminUsers.id, { onDelete: 'set null' }),
    sessionId: uuid('session_id').references(() => conversationSessions.id, {
      onDelete: 'set null',
    }),
    platform: varchar('platform', { length: 16 }),
    appVersion: varchar('app_version', { length: 32 }),
    osVersion: varchar('os_version', { length: 32 }),
    /** Who wrote last (learner | team): the queue shows who is waiting. */
    lastFrom: varchar('last_from', { length: 16 }).notNull().default('learner'),
    learnerUnread: boolean('learner_unread').notNull().default(false),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('support_tickets_number_key').on(t.number),
    index('support_tickets_user_idx').on(t.userId, t.lastMessageAt),
    index('support_tickets_queue_idx').on(t.status, t.lastMessageAt),
  ],
);

export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuid('id').primaryKey(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    /** note = visible to the team only. */
    author: supportAuthor('author').notNull(),
    adminId: uuid('admin_id').references(() => adminUsers.id, { onDelete: 'set null' }),
    body: varchar('body', { length: 4000 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('support_messages_ticket_idx').on(t.ticketId, t.createdAt)],
);

export type SupportTicketRow = typeof supportTickets.$inferSelect;

/** Explanations of single words, shared by all learners with the same first language (no personal data). */
export const wordLookups = pgTable(
  'word_lookups',
  {
    word: varchar('word', { length: 40 }).notNull(),
    /** The learner's first language code, or '' for none. */
    language: varchar('language', { length: 8 }).notNull(),
    childMode: boolean('child_mode').notNull(),
    info: jsonb('info').$type<WordInfo>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.word, t.language, t.childMode] })],
);

/** Why learners say they are cancelling, so the team can fix the real reasons. */
export const cancelFeedback = pgTable(
  'cancel_feedback',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    plan: varchar('plan', { length: 16 }).notNull(),
    store: varchar('store', { length: 16 }),
    reason: varchar('reason', { length: 24 }).notNull(),
    note: varchar('note', { length: 500 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('cancel_feedback_created_idx').on(t.createdAt)],
);

/** Days a streak freeze covered. `month` (YYYY-MM, the learner's) is when it was used. */
export const streakFreezes = pgTable(
  'streak_freezes',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: varchar('day', { length: 10 }).notNull(),
    month: varchar('month', { length: 7 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('streak_freezes_user_day_idx').on(t.userId, t.day)],
);

/** A parent's consent for a child (under 13) to talk to the coach. One per child. */
export const parentalConsents = pgTable(
  'parental_consents',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    parentEmail: varchar('parent_email', { length: 320 }).notNull(),
    /** The parent's link holds the token; only its hash is stored. */
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    status: varchar('status', { length: 16 }).notNull(), // pending | granted | refused
    sentCount: integer('sent_count').notNull().default(1),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }).notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    /** The parent deleted the account: signing in again must not bring it back. */
    closedByParentAt: timestamp('closed_by_parent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('parental_consents_user_key').on(t.userId),
    uniqueIndex('parental_consents_token_key').on(t.tokenHash),
  ],
);

export type ConversationSessionRow = typeof conversationSessions.$inferSelect;
export type CorrectionRow = typeof corrections.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type LearnerProfileRow = typeof learnerProfiles.$inferSelect;
export type RefreshTokenRow = typeof refreshTokens.$inferSelect;
