import type { Env } from './config/env.js';
import type { Db } from './db/client.js';
import type { Logger } from './lib/logger.js';
import type { Redis } from './infra/redis.js';
import type { RateLimiter } from './infra/rate-limit.js';
import type { EmailMessage } from './infra/mailer.js';
import type { AnswerScorer } from './modules/assessments/scorer.js';

/** Everything a request handler may need. Built once in server.ts, replaced with fakes in tests. */
export interface Deps {
  env: Env;
  logger: Logger;
  db: Db;
  redis: Redis;
  rateLimiter: RateLimiter;
  /** Delivers an email; in production this enqueues a job for the worker. */
  sendEmail: (message: EmailMessage, requestId?: string) => Promise<void>;
  /** Queues post-session analysis. Must be idempotent per session (the job id is the session id). */
  enqueueFeedback: (sessionId: string, requestId?: string) => Promise<void>;
  /** Scores one spoken placement answer (Claude in production, a fake in tests). */
  answerScorer: AnswerScorer;
  now: () => Date;
}
