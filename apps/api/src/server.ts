import Anthropic from '@anthropic-ai/sdk';
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import type { Deps } from './container.js';
import { createDatabase } from './db/client.js';
import { RateLimiter } from './infra/rate-limit.js';
import { createQueues } from './infra/queues.js';
import { createRedis } from './infra/redis.js';
import { createLogger } from './lib/logger.js';
import { ClaudeAnswerScorer } from './modules/assessments/scorer.js';
import { ClaudeTextCoach } from './modules/conversations/text-coach.js';
import { ClaudeSupportDrafter } from './modules/support/drafter.js';
import { ClaudeWordLookup } from './modules/words/lookup.js';
import { GoogleJwtVerifier } from './modules/auth/google.js';
import { createPushSender } from './modules/notifications/push.js';

const env = loadEnv();
const logger = createLogger(env);
const database = createDatabase(env.DATABASE_URL, env.DATABASE_POOL_MAX);
const redis = createRedis(env.REDIS_URL);
const queues = createQueues(env.REDIS_URL);

const deps: Deps = {
  env,
  logger,
  db: database.db,
  redis,
  rateLimiter: new RateLimiter(redis),
  sendEmail: async (message, requestId) => {
    await queues.email.add('send', { message, ...(requestId ? { requestId } : {}) });
  },
  enqueueFeedback: async (sessionId, requestId) => {
    await queues.feedback.add(
      'analyse',
      { sessionId, ...(requestId ? { requestId } : {}) },
      { jobId: sessionId },
    );
  },
  // A resumed campaign gets a new job; reruns are harmless because sends are deduplicated.
  enqueueCampaign: async (campaignId) => {
    await queues.campaigns.add('send', { campaignId }, { jobId: `${campaignId}-${Date.now()}` });
  },
  // Placement answers are scored while the learner waits; the SDK's own retries cover blips.
  answerScorer: new ClaudeAnswerScorer(new Anthropic({ timeout: 20_000, maxRetries: 1 }), {
    model: env.ASSESSMENT_MODEL,
    effort: env.ASSESSMENT_EFFORT,
    logger,
  }),
  push: createPushSender(env, logger),
  textCoach: new ClaudeTextCoach(new Anthropic({ timeout: 30_000, maxRetries: 1 }), {
    model: env.TEXT_COACH_MODEL,
    effort: env.TEXT_COACH_EFFORT,
    logger,
  }),
  supportDrafter: new ClaudeSupportDrafter(new Anthropic({ timeout: 60_000, maxRetries: 1 }), {
    model: env.SUPPORT_DRAFT_MODEL,
    effort: env.SUPPORT_DRAFT_EFFORT,
    logger,
  }),
  googleVerifier: new GoogleJwtVerifier(env.GOOGLE_CLIENT_IDS),
  wordLookup: new ClaudeWordLookup(new Anthropic({ timeout: 30_000, maxRetries: 1 }), {
    model: env.WORD_LOOKUP_MODEL,
    effort: env.WORD_LOOKUP_EFFORT,
    logger,
  }),
  now: () => new Date(),
};

const server = createServer(createApp(deps));
server.keepAliveTimeout = 65_000; // longer than typical load balancer idle timeout
server.listen(env.PORT, () => logger.info({ port: env.PORT }, 'API listening'));

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  const force = setTimeout(() => process.exit(1), 15_000);
  force.unref();
  server.close(async () => {
    await Promise.allSettled([database.close(), queues.close(), redis.quit()]);
    process.exit(0);
  });
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (err) => logger.error({ err }, 'unhandled rejection'));
