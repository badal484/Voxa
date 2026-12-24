import { z } from 'zod';
import { SCENARIO_IDS } from './scenarios.js';

export const CONVERSATION_STATUSES = [
  'created',
  'active',
  'completed',
  'failed',
  'abandoned',
] as const;
export const conversationStatusSchema = z.enum(CONVERSATION_STATUSES);
export type ConversationStatus = z.infer<typeof conversationStatusSchema>;

export const FEEDBACK_STATUSES = ['pending', 'processing', 'ready', 'failed', 'skipped'] as const;
export const feedbackStatusSchema = z.enum(FEEDBACK_STATUSES);
export type FeedbackStatus = z.infer<typeof feedbackStatusSchema>;

export const CORRECTION_CATEGORIES = [
  'grammar',
  'vocabulary',
  'naturalness',
  'pronunciation',
  'fluency',
] as const;
export const correctionCategorySchema = z.enum(CORRECTION_CATEGORIES);
export type CorrectionCategory = z.infer<typeof correctionCategorySchema>;

/** Voice is the product; text chat is the fallback when the learner can't speak right now. */
export const CONVERSATION_MODES = ['voice', 'text'] as const;
export const conversationModeSchema = z.enum(CONVERSATION_MODES);
export type ConversationMode = z.infer<typeof conversationModeSchema>;

/** POST /v1/conversations */
export const createConversationBodySchema = z.object({ scenarioId: z.enum(SCENARIO_IDS) }).strict();
export type CreateConversationBody = z.infer<typeof createConversationBodySchema>;

export const createConversationResponseSchema = z.object({
  sessionId: z.string(),
  livekitUrl: z.string(),
  token: z.string(),
  tokenExpiresAt: z.string(),
  maxMinutes: z.number().int(),
});
export type CreateConversationResponse = z.infer<typeof createConversationResponseSchema>;

export const correctionSchema = z.object({
  id: z.string(),
  position: z.number().int(),
  category: correctionCategorySchema,
  original: z.string(),
  corrected: z.string(),
  explanation: z.string(),
  /** The explanation in the learner's first language (absent for English speakers). */
  explanationNative: z.string().nullable(),
});
export type Correction = z.infer<typeof correctionSchema>;

export const conversationSummarySchema = z.object({
  id: z.string(),
  scenarioId: z.string(),
  mode: conversationModeSchema,
  status: conversationStatusSchema,
  feedbackStatus: feedbackStatusSchema,
  startedAt: z.string().nullable(),
  endedAt: z.string().nullable(),
  durationSeconds: z.number().int().nullable(),
  createdAt: z.string(),
});
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;

export const transcriptTurnSchema = z.object({
  role: z.enum(['coach', 'learner']),
  text: z.string().max(4000),
  /** ms since the session started */
  atMs: z.number().int().nonnegative(),
  interrupted: z.boolean().optional(),
});
export type TranscriptTurn = z.infer<typeof transcriptTurnSchema>;

// ---- Text chat (POST /v1/conversations/text, /:id/messages, /:id/end) ----

/** Same scenarios as voice conversations; level tests are spoken only. */
export const createTextConversationBodySchema = createConversationBodySchema;

export const sendTextMessageBodySchema = z
  .object({ text: z.string().trim().min(1).max(1000) })
  .strict();
export type SendTextMessageBody = z.infer<typeof sendTextMessageBodySchema>;

export const textConversationSchema = z.object({
  sessionId: z.string(),
  status: conversationStatusSchema,
  maxMinutes: z.number().int(),
  /** After this the chat ends and feedback is prepared. */
  endsAt: z.string(),
  turns: z.array(transcriptTurnSchema),
});
export type TextConversation = z.infer<typeof textConversationSchema>;

export const conversationDetailSchema = conversationSummarySchema.extend({
  /** What went well, written to the learner. Null until feedback is ready. */
  praise: z.string().nullable(),
  corrections: z.array(correctionSchema),
  transcript: z.array(transcriptTurnSchema),
  stats: z
    .object({
      learnerTurns: z.number().int(),
      learnerWords: z.number().int(),
      wordsPerMinute: z.number().nullable(),
      /** The learner's share of all words spoken, 0–100. */
      talkShare: z.number().int().nullable(),
    })
    .nullable(),
});
export type ConversationDetail = z.infer<typeof conversationDetailSchema>;

// ---- Internal API used by the voice agent (authenticated with a shared key) ----

export const agentContextSchema = z.object({
  sessionId: z.string(),
  scenarioId: z.string(),
  maxMinutes: z.number().int(),
  learner: z.object({
    displayName: z.string().nullable(),
    nativeLanguage: z.string().nullable(),
    goal: z.string().nullable(),
    jobTitle: z.string().nullable(),
    cefrLevel: z.string().nullable(),
    correctionStyle: z.string(),
    teenMode: z.boolean(),
    childMode: z.boolean(),
    /** The coach the learner chose (name, manner and voice). */
    coach: z.enum(['maya', 'arjun', 'grace']).default('maya'),
  }),
  /** Mistakes from recent sessions the coach can gently recycle. */
  recentCorrections: z.array(z.object({ original: z.string(), corrected: z.string() })),
  /** Skills to create chances for in this conversation, with a tip for the coach. */
  focusSkills: z.array(z.object({ title: z.string(), tip: z.string().nullable() })).default([]),
  /** Things the learner told the coach before, to bring up naturally. */
  memories: z.array(z.string()).default([]),
  /** Set when this session is a placement test or check-in instead of a conversation. */
  assessment: z
    .object({
      id: z.string(),
      kind: z.enum(['placement', 'checkin']),
      item: z.object({
        id: z.string(),
        kind: z.string(),
        prompt: z.string(),
        display: z.string().nullable(),
        index: z.number().int(),
        total: z.number().int(),
      }),
    })
    .nullable()
    .default(null),
});
export type AgentContext = z.infer<typeof agentContextSchema>;

export const END_REASONS = [
  'learner_left',
  'time_limit',
  'learner_ended',
  'agent_error',
  'idle',
] as const;

export const completeSessionBodySchema = z
  .object({
    endedReason: z.enum(END_REASONS),
    transcript: z.array(transcriptTurnSchema).max(500),
    startedAt: z.iso.datetime(),
    endedAt: z.iso.datetime(),
    /** How many times the learner asked for a hint. */
    hintsUsed: z.number().int().min(0).max(100).optional(),
  })
  .strict();
export type CompleteSessionBody = z.infer<typeof completeSessionBodySchema>;
