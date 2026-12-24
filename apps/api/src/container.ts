import type { Env } from './config/env.js';
import type { Db } from './db/client.js';
import type { Logger } from './lib/logger.js';
import type { Redis } from './infra/redis.js';
import type { RateLimiter } from './infra/rate-limit.js';
import type { EmailMessage } from './infra/mailer.js';
import type { AnswerScorer } from './modules/assessments/scorer.js';
import type { TextCoach } from './modules/conversations/text-coach.js';
import type { SupportDrafter } from './modules/support/drafter.js';
import type { WordLookup } from './modules/words/lookup.js';
import type { GoogleTokenVerifier } from './modules/auth/google.js';
import type { PushSender } from './modules/notifications/push.js';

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
  /** Queues a campaign for the worker to send in batches (job id = campaign id). */
  enqueueCampaign: (campaignId: string) => Promise<void>;
  /** Scores one spoken placement answer (Claude in production, a fake in tests). */
  answerScorer: AnswerScorer;
  /** Push notifications (FCM in production, the log in development, a fake in tests). */
  push: PushSender;
  /** Writes the coach's text-chat replies (Claude in production, a fake in tests). */
  textCoach: TextCoach;
  /** Suggests support replies for the team to edit (Claude in production, a fake in tests). */
  supportDrafter: SupportDrafter;
  wordLookup: WordLookup;
  googleVerifier: GoogleTokenVerifier;
  now: () => Date;
}
