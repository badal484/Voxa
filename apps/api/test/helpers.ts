import type { GoogleIdentity } from '../src/modules/auth/google.js';
import type { WordLookupInput } from '../src/modules/words/lookup.js';
import { pino } from 'pino';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv, type Env } from '../src/config/env.js';
import type { Deps } from '../src/container.js';
import { createDatabase, type Database } from '../src/db/client.js';
import type { EmailMessage } from '../src/infra/mailer.js';
import { RateLimiter } from '../src/infra/rate-limit.js';
import { createRedis, type Redis } from '../src/infra/redis.js';
import type { AnswerScore, ScoreInput } from '../src/modules/assessments/scorer.js';
import type { TextCoachInput } from '../src/modules/conversations/text-coach.js';
import type { SupportDraftInput } from '../src/modules/support/drafter.js';
import type { PushMessage, PushResult } from '../src/modules/notifications/push.js';

export interface TestContext {
  app: ReturnType<typeof createApp>;
  deps: Deps;
  emails: EmailMessage[];
  /** Campaign ids passed to enqueueCampaign. */
  campaignJobs: string[];
  /** Session ids passed to enqueueFeedback. */
  feedbackJobs: string[];
  clock: { now: Date; advance: (ms: number) => void };
  /** How the fake scorer rates answers; replace per test. */
  scorer: { fn: (input: ScoreInput) => AnswerScore | Promise<AnswerScore>; calls: ScoreInput[] };
  /** Pushes "sent" in this test; set `dead` to tokens the fake provider reports as uninstalled. */
  pushes: { sent: { tokens: string[]; message: PushMessage }[]; dead: Set<string> };
  /** The fake text coach: set `fn` to change replies (throw to simulate an outage). */
  coach: { fn: (input: TextCoachInput) => string | Promise<string>; calls: TextCoachInput[] };
  /** What the fake support drafter was asked. */
  drafts: SupportDraftInput[];
  /** Words the fake lookup was asked to explain. */
  words: WordLookupInput[];
  /** Google ID tokens the fake accepts: token → identity. Set `off` to turn Google sign-in off. */
  google: { tokens: Map<string, GoogleIdentity>; off: boolean };
  close: () => Promise<void>;
  reset: () => Promise<void>;
}

const BASE_ENV = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  JWT_SECRET: 'test-jwt-secret-that-is-long-enough-1234567890',
  OTP_SECRET: 'test-otp-secret-that-is-long-enough-1234567890',
  OTP_RESEND_COOLDOWN_SECONDS: '0',
  INTERNAL_API_KEY: 'test-internal-key-that-is-long-enough-123456',
  LIVEKIT_URL: 'wss://livekit.test',
  LIVEKIT_API_KEY: 'test-key',
  LIVEKIT_API_SECRET: 'test-secret-that-is-long-enough-for-hs256-signing',
  ADMIN_ENCRYPTION_KEY: 'test-admin-encryption-key-that-is-long-enough',
  REVENUECAT_WEBHOOK_AUTH: 'Bearer test-revenuecat-webhook-secret',
  NOTIFICATION_HOLDOUT_PERCENT: '0',
};

let shared: { database: Database; redis: Redis } | undefined;

export async function createTestContext(
  envOverrides: Record<string, string> = {},
): Promise<TestContext> {
  const env: Env = loadEnv({ ...process.env, ...BASE_ENV, ...envOverrides });
  shared ??= { database: createDatabase(env.DATABASE_URL, 5), redis: createRedis(env.REDIS_URL) };
  const { database, redis } = shared;
  const emails: EmailMessage[] = [];
  const feedbackJobs: string[] = [];
  const campaignJobs: string[] = [];
  const clock = {
    now: new Date(),
    advance(ms: number) {
      clock.now = new Date(clock.now.getTime() + ms);
    },
  };
  const scorer: TestContext['scorer'] = {
    fn: () => ({
      intent: 'answer',
      score: 0.6,
      range: 'B1',
      accuracy: 'B1',
      fluency: 'B1',
      coherence: 'B1',
    }),
    calls: [],
  };
  const pushes: TestContext['pushes'] = { sent: [], dead: new Set() };
  const drafts: SupportDraftInput[] = [];
  const words: WordLookupInput[] = [];
  const google = { tokens: new Map<string, GoogleIdentity>(), off: false };
  const coach: TestContext['coach'] = {
    fn: ({ turns }) => (turns.length === 0 ? 'Hi! How was your day?' : `Reply ${turns.length}`),
    calls: [],
  };
  const deps: Deps = {
    env,
    logger: pino({ level: 'silent' }),
    db: database.db,
    redis,
    rateLimiter: new RateLimiter(redis),
    sendEmail: async (m) => void emails.push(m),
    enqueueFeedback: async (id) => void feedbackJobs.push(id),
    enqueueCampaign: async (id) => void campaignJobs.push(id),
    answerScorer: {
      score: async (input) => {
        scorer.calls.push(input);
        return scorer.fn(input);
      },
    },
    push: {
      send: async (tokens, message): Promise<PushResult[]> => {
        pushes.sent.push({ tokens, message });
        return tokens.map((token) => ({
          token,
          ok: !pushes.dead.has(token),
          invalid: pushes.dead.has(token),
        }));
      },
    },
    textCoach: {
      reply: async (input) => {
        coach.calls.push(input);
        return coach.fn(input);
      },
    },
    googleVerifier: {
      verify: (idToken) => {
        if (google.off) return null;
        const identity = google.tokens.get(idToken);
        return identity ? Promise.resolve(identity) : Promise.reject(new Error('bad token'));
      },
    },
    wordLookup: {
      lookup: async (input) => {
        words.push(input);
        return {
          word: input.word,
          ipa: '/ˈtest/',
          partOfSpeech: 'noun',
          stress: input.word.toUpperCase(),
          meaning: `What ${input.word} means.`,
          translation: input.languageName ? `(${input.languageName})` : null,
          example: `A sentence with ${input.word}.`,
        };
      },
    },
    supportDrafter: {
      draft: async (input) => {
        drafts.push(input);
        return `Hi ${input.learner.displayName ?? 'there'}, thanks for writing.\n\nVoxa Support`;
      },
    },
    now: () => clock.now,
  };
  return {
    app: createApp(deps),
    deps,
    emails,
    feedbackJobs,
    clock,
    scorer,
    pushes,
    campaignJobs,
    coach,
    drafts,
    words,
    google,
    async reset() {
      words.length = 0;
      google.tokens.clear();
      google.off = false;
      coach.calls.length = 0;
      drafts.length = 0;
      coach.fn = ({ turns }) =>
        turns.length === 0 ? 'Hi! How was your day?' : `Reply ${turns.length}`;
      pushes.sent.length = 0;
      pushes.dead.clear();
      emails.length = 0;
      scorer.calls.length = 0;
      scorer.fn = () => ({
        intent: 'answer',
        score: 0.6,
        range: 'B1',
        accuracy: 'B1',
        fluency: 'B1',
        coherence: 'B1',
      });
      feedbackJobs.length = 0;
      campaignJobs.length = 0;
      clock.now = new Date();
      await database.pool.query(
        'TRUNCATE users, otp_codes, conversation_sessions, corrections, webhook_events, promo_codes, offers, campaigns, admin_users RESTART IDENTITY CASCADE',
      );
      await redis.flushdb();
    },
    async close() {
      if (shared) {
        await shared.database.close();
        await shared.redis.quit();
        shared = undefined;
      }
    },
  };
}

/** A signed-in learner who finished onboarding. */
export async function onboardedUser(ctx: TestContext, email = 'priya@example.com') {
  const { accessToken } = await signIn(ctx, email);
  const auth = { Authorization: `Bearer ${accessToken}` };
  await request(ctx.app)
    .patch('/v1/me/profile')
    .set(auth)
    .send({
      displayName: 'Priya',
      nativeLanguage: 'hi',
      ageBand: '25_34',
      goal: 'job_interview',
      jobTitle: 'Software tester',
      dailyMinutes: 15,
      completeOnboarding: true,
    })
    .expect(200);
  return auth;
}

export function lastCode(ctx: TestContext): string {
  const m = ctx.emails.at(-1);
  const code = m?.text.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error('no code email was sent');
  return code;
}

/** Full sign-in: request a code, read it from the captured email, verify it. */
export async function signIn(ctx: TestContext, email = 'priya@example.com') {
  await request(ctx.app).post('/v1/auth/email/request-code').send({ email }).expect(202);
  const res = await request(ctx.app)
    .post('/v1/auth/email/verify')
    .send({ email, code: lastCode(ctx), device: { platform: 'android', appVersion: '1.0.0' } })
    .expect(200);
  return res.body as { accessToken: string; refreshToken: string; isNewUser: boolean };
}

/** A parent has said yes for this learner (as from the parent's page), for child-mode tests. */
export async function grantParentalConsent(ctx: TestContext, auth: Record<string, string>) {
  await request(ctx.app)
    .post('/v1/me/parental-consent')
    .set(auth)
    .send({ parentEmail: 'parent@example.com' })
    .expect(200);
  const link = ctx.emails.at(-1)?.text.match(/(\/parent\/consent\/[A-Za-z0-9_-]+)/)?.[1];
  if (!link) throw new Error('no consent link');
  await request(ctx.app).post(link).type('form').send({ action: 'approve' }).expect(200);
}
