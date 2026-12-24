import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z.url(),
    DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
    REDIS_URL: z.url(),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_KEY_ID: z.string().min(1).default('k1'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(15 * 60),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
    OTP_SECRET: z.string().min(32, 'OTP_SECRET must be at least 32 characters'),
    OTP_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(10 * 60),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
    OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().nonnegative().default(60),
    /** App Store and Play review: this one email signs in with REVIEW_ACCOUNT_CODE and gets no email.
     * Set both for the review, unset them after approval. */
    /** Where parents' consent links point (this API's public address). */
    PUBLIC_API_URL: z.url().default('http://localhost:4000'),
    /** OAuth client ids allowed to sign in with Google (comma-separated; the web client id the app uses). Empty: Google sign-in off. */
    GOOGLE_CLIENT_IDS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    REVIEW_ACCOUNT_EMAIL: z
      .email()
      .transform((e) => e.trim().toLowerCase())
      .optional(),
    REVIEW_ACCOUNT_CODE: z
      .string()
      .regex(/^\d{6}$/, 'REVIEW_ACCOUNT_CODE must be 6 digits')
      .optional(),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    EMAIL_PROVIDER: z.enum(['console', 'resend']).default('console'),
    EMAIL_FROM: z.string().default('Voxa <hello@example.com>'),
    RESEND_API_KEY: z.string().optional(),
    TRUST_PROXY: z.coerce.number().int().nonnegative().default(1),

    // Voice conversations (LiveKit). Defaults match `livekit-server --dev`.
    LIVEKIT_URL: z.string().default('ws://localhost:7880'),
    LIVEKIT_API_KEY: z.string().min(1).default('devkey'),
    LIVEKIT_API_SECRET: z.string().min(6).default('secret'),
    LIVEKIT_AGENT_NAME: z.string().min(1).default('voxa-coach'),
    CONVERSATION_MAX_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
    /** Abuse guard until plans and entitlements arrive in Phase 3. */
    CONVERSATIONS_PER_DAY: z.coerce.number().int().positive().default(30),
    /** Shared secret the voice agent uses to call /internal routes. */
    INTERNAL_API_KEY: z.string().min(32, 'INTERNAL_API_KEY must be at least 32 characters'),

    // Post-session feedback (worker). The Claude SDK reads ANTHROPIC_API_KEY itself.
    FEEDBACK_MODEL: z.string().min(1).default('claude-opus-5-6'),
    FEEDBACK_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('high'),
    // Scores each spoken placement answer while the learner waits: keep effort low for speed.
    ASSESSMENT_MODEL: z.string().min(1).default('claude-opus-5-6'),
    ASSESSMENT_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('low'),
    // Text chat (fallback when the learner can't speak). The learner waits for each reply.
    TEXT_COACH_MODEL: z.string().min(1).default('claude-opus-5-6'),
    TEXT_COACH_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('low'),
    SUPPORT_DRAFT_MODEL: z.string().min(1).default('claude-opus-5-6'),
    SUPPORT_DRAFT_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('low'),
    WORD_LOOKUP_MODEL: z.string().min(1).default('claude-opus-5-6'),
    WORD_LOOKUP_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('low'),

    // Billing (RevenueCat). The webhook's Authorization header must equal this value exactly.
    REVENUECAT_WEBHOOK_AUTH: z.string().min(16).optional(),
    /** Secret API key, to sync a purchase at once instead of waiting for the webhook. */
    REVENUECAT_SECRET_KEY: z.string().min(10).optional(),
    REVENUECAT_API_URL: z.url().default('https://api.revenuecat.com'),

    // Push notifications. `log` writes them to the log (development); `fcm` sends through Firebase.
    PUSH_PROVIDER: z.enum(['log', 'fcm']).default('log'),
    /** Firebase service account JSON (one line) when PUSH_PROVIDER=fcm. */
    FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
    /** Share of learners (0–100) who get no optional notifications, to measure their effect. */
    NOTIFICATION_HOLDOUT_PERCENT: z.coerce.number().min(0).max(50).default(5),

    // Admin panel.
    /** Encrypts admins' authenticator secrets at rest (AES-256-GCM key material). */
    ADMIN_ENCRYPTION_KEY: z.string().min(32, 'ADMIN_ENCRYPTION_KEY must be at least 32 characters'),
    ADMIN_SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(240).default(30),
    ADMIN_SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(24).default(12),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (env.EMAIL_PROVIDER === 'console')
        ctx.addIssue({
          code: 'custom',
          path: ['EMAIL_PROVIDER'],
          message: 'console email is not allowed in production',
        });
      if (env.LIVEKIT_API_KEY === 'devkey' || env.LIVEKIT_API_SECRET.length < 32)
        ctx.addIssue({
          code: 'custom',
          path: ['LIVEKIT_API_SECRET'],
          message: 'use real LiveKit credentials (secret of 32+ characters) in production',
        });
      if (
        env.JWT_SECRET.startsWith('change-me') ||
        env.OTP_SECRET.startsWith('change-me') ||
        env.INTERNAL_API_KEY.startsWith('change-me') ||
        env.ADMIN_ENCRYPTION_KEY.startsWith('change-me')
      )
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_SECRET'],
          message: 'replace the example secrets',
        });
    }
    if (env.NODE_ENV === 'production' && !env.REVENUECAT_WEBHOOK_AUTH)
      ctx.addIssue({
        code: 'custom',
        path: ['REVENUECAT_WEBHOOK_AUTH'],
        message: 'required in production, or anyone could fake purchases',
      });
    if (!env.REVIEW_ACCOUNT_EMAIL !== !env.REVIEW_ACCOUNT_CODE)
      ctx.addIssue({
        code: 'custom',
        path: ['REVIEW_ACCOUNT_CODE'],
        message: 'set REVIEW_ACCOUNT_EMAIL and REVIEW_ACCOUNT_CODE together, or neither',
      });
    if (
      env.NODE_ENV === 'production' &&
      env.REVIEW_ACCOUNT_CODE &&
      isGuessable(env.REVIEW_ACCOUNT_CODE)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['REVIEW_ACCOUNT_CODE'],
        message: 'choose a code that is not a repeated digit or a run like 123456',
      });
    if (env.PUSH_PROVIDER === 'fcm' && !env.FIREBASE_SERVICE_ACCOUNT)
      ctx.addIssue({
        code: 'custom',
        path: ['FIREBASE_SERVICE_ACCOUNT'],
        message: 'required when PUSH_PROVIDER=fcm',
      });
    if (env.EMAIL_PROVIDER === 'resend' && !env.RESEND_API_KEY)
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'required when EMAIL_PROVIDER=resend',
      });
  });

export type Env = z.infer<typeof envSchema>;

/** 000000, 777777, 123456, 987654 and the like: the first codes anyone tries. */
export function isGuessable(code: string): boolean {
  const d = [...code].map(Number);
  const steps = new Set(d.slice(1).map((x, i) => x - d[i]!));
  return steps.size === 1 && [0, 1, -1].includes([...steps][0]!);
}

/** Parse and validate the environment once at start-up; fail fast with a readable message. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${lines}`);
  }
  return result.data;
}
