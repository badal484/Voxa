import { z } from 'zod';
import { parentalConsentSchema } from './consent.js';
import { cefrLevelSchema } from './cefr.js';
import { NATIVE_LANGUAGE_CODES } from './languages.js';

export const GOALS = [
  'job_interview',
  'work',
  'study_abroad',
  'travel',
  'exam',
  'daily_life',
] as const;
export const goalSchema = z.enum(GOALS);
export type Goal = z.infer<typeof goalSchema>;

export const AGE_BANDS = ['under_13', '13_17', '18_24', '25_34', '35_49', '50_plus'] as const;
export const ageBandSchema = z.enum(AGE_BANDS);
export type AgeBand = z.infer<typeof ageBandSchema>;

/** Under 18: teen mode (no offers or marketing, age-appropriate topics). */
export const isMinor = (band: string | null | undefined): boolean =>
  band === 'under_13' || band === '13_17';
/** Under 13: child mode on top of teen mode (child-friendly coach, nothing personal remembered). */
export const isChild = (band: string | null | undefined): boolean => band === 'under_13';

export const CORRECTION_STYLES = ['gentle', 'balanced', 'strict'] as const;
export const correctionStyleSchema = z.enum(CORRECTION_STYLES);

export const COACHES = ['maya', 'arjun', 'grace'] as const;
export const coachSchema = z.enum(COACHES);
export type Coach = z.infer<typeof coachSchema>;

/** Who each coach is. Every coach understands every accent; only the voice and manner differ. */
export const COACH_PROFILES: Record<
  Coach,
  { name: string; mood: string; accent: string; manner: string }
> = {
  maya: {
    name: 'Maya',
    mood: 'Warm and patient',
    accent: 'American English',
    manner: 'Warm, patient and encouraging; gives the learner time to think.',
  },
  arjun: {
    name: 'Arjun',
    mood: 'Upbeat and direct',
    accent: 'British English',
    manner:
      'Upbeat and direct; keeps the pace lively and pushes a little when the learner is ready.',
  },
  grace: {
    name: 'Grace',
    mood: 'Calm and thoughtful',
    accent: 'Australian English',
    manner: 'Calm and thoughtful; asks curious follow-up questions and explains fixes clearly.',
  },
};

export const DAILY_MINUTES = [5, 10, 15, 25] as const;

/** "HH:MM" 24-hour local time. */
const localTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');

export const learnerProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(60).nullable(),
  nativeLanguage: z.enum(NATIVE_LANGUAGE_CODES).nullable(),
  ageBand: ageBandSchema.nullable(),
  goal: goalSchema.nullable(),
  jobTitle: z.string().trim().max(80).nullable(),
  dailyMinutes: z.union(DAILY_MINUTES.map((m) => z.literal(m))).nullable(),
  reminderTime: localTimeSchema.nullable(),
  timezone: z.string().max(64).nullable(),
  coach: coachSchema,
  correctionStyle: correctionStyleSchema,
  cefrLevel: cefrLevelSchema.nullable(),
  score: z.number().int().min(0).max(100).nullable(),
  onboardingCompletedAt: z.iso.datetime().nullable(),
});
export type LearnerProfile = z.infer<typeof learnerProfileSchema>;

export const meSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  createdAt: z.iso.datetime(),
  /** Derived: under-18 accounts get teen mode (no offers, no public sharing). */
  teenMode: z.boolean(),
  /** Derived: under-13 accounts also get child mode (see isChild). */
  childMode: z.boolean(),
  /** Child mode: whether a parent has approved (see consent.ts). */
  parentalConsent: parentalConsentSchema,
  profile: learnerProfileSchema,
});
export type Me = z.infer<typeof meSchema>;

/** Fields a learner can change. Level and score are set by assessments, never by the client. */
export const updateProfileBodySchema = learnerProfileSchema
  .omit({ cefrLevel: true, score: true, onboardingCompletedAt: true })
  .partial()
  .extend({ completeOnboarding: z.boolean().optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type UpdateProfileBody = z.infer<typeof updateProfileBodySchema>;
