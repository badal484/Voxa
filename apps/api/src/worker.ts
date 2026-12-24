import Anthropic from '@anthropic-ai/sdk';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import { and, eq, isNotNull, lt, or } from 'drizzle-orm';
import { loadEnv } from './config/env.js';
import { createDatabase } from './db/client.js';
import { conversationSessions, otpCodes, refreshTokens } from './db/schema.js';
import { createMailer } from './infra/mailer.js';
import {
  bullConnection,
  FEEDBACK_ATTEMPTS,
  QUEUE_NAMES,
  type CampaignJob,
  type EmailJob,
  type FeedbackJob,
} from './infra/queues.js';
import { createLogger } from './lib/logger.js';
import { PermanentFeedbackError } from './modules/feedback/analyzer.js';
import { ClaudeFeedbackAnalyzer } from './modules/feedback/claude-analyzer.js';
import { FeedbackService } from './modules/feedback/feedback.service.js';
import { AssessmentsService } from './modules/assessments/assessments.service.js';
import { fallbackScore } from './modules/assessments/scorer.js';
import { LearningService } from './modules/learning/learning.service.js';
import { ConversationsService } from './modules/conversations/conversations.service.js';
import { CampaignsService } from './modules/admin/campaigns.service.js';
import { purgeDeletedAccounts } from './modules/users/purge.js';
import { JourneyRunner } from './modules/notifications/journeys.js';
import { NotificationsService } from './modules/notifications/notifications.service.js';
import { createPushSender } from './modules/notifications/push.js';

const env = loadEnv();
const logger = createLogger(env).child({ process: 'worker' });
const mailer = createMailer(env, logger);
const database = createDatabase(env.DATABASE_URL, 4);
const connection = bullConnection(env.REDIS_URL);

const emailWorker = new Worker<EmailJob>(
  QUEUE_NAMES.email,
  async (job) => {
    await mailer.send(job.data.message);
    logger.info({ jobId: job.id, requestId: job.data.requestId }, 'email sent');
  },
  { connection, concurrency: 10 },
);

const learning = new LearningService({ db: database.db, now: () => new Date() });
// Only used to close tests a lost agent left open; it never scores answers.
const staleAssessments = new AssessmentsService(
  {
    db: database.db,
    now: () => new Date(),
    logger,
    answerScorer: { score: async ({ item, answer }) => fallbackScore(item, answer) },
  },
  null,
  learning,
);

// Closes idle text chats through the normal end-of-session path (which queues feedback).
const feedbackQueue = new Queue<FeedbackJob>(QUEUE_NAMES.feedback, { connection });
const textChats = new ConversationsService(
  {
    db: database.db,
    env,
    now: () => new Date(),
    enqueueFeedback: async (sessionId, requestId) => {
      await feedbackQueue.add('analyse', { sessionId, requestId }, { jobId: sessionId });
    },
  },
  learning,
  // Never opens sessions, so the allowance is never asked for.
  { allowance: async () => ({ plan: 'free', minutes: 0 }) },
);

// Post-session feedback: Claude reads the transcript, picks the 3 most useful fixes and
// updates the learner model (skill evidence, notebook cards, coach memories).
const feedback = new FeedbackService(
  database.db,
  new ClaudeFeedbackAnalyzer(new Anthropic(), {
    model: env.FEEDBACK_MODEL,
    effort: env.FEEDBACK_EFFORT,
    logger,
  }),
  learning,
  logger,
);
const feedbackWorker = new Worker<FeedbackJob>(
  QUEUE_NAMES.feedback,
  async (job) => {
    try {
      return await feedback.process(job.data.sessionId);
    } catch (err) {
      if (err instanceof PermanentFeedbackError) throw new UnrecoverableError(err.message);
      throw err;
    }
  },
  { connection, concurrency: 8 },
);
feedbackWorker.on('failed', (job, err) => {
  if (!job) return;
  const final = err instanceof UnrecoverableError || job.attemptsMade >= FEEDBACK_ATTEMPTS;
  if (final) void feedback.markFailed(job.data.sessionId);
});

// Housekeeping: delete codes older than a day and refresh tokens dead for over 7 days.
const maintenanceQueue = new Queue(QUEUE_NAMES.maintenance, { connection });
await maintenanceQueue.upsertJobScheduler(
  'cleanup',
  { pattern: '17 * * * *' },
  { name: 'cleanup' },
);
// Accounts whose 30-day deletion grace period has ended are deleted for good, once a day.
await maintenanceQueue.upsertJobScheduler(
  'purge-deleted',
  { pattern: '41 2 * * *' },
  {
    name: 'purge-deleted',
    opts: { attempts: 10, backoff: { type: 'exponential', delay: 60_000 } },
  },
);
// Automatic messages (reminders, streaks, reviews, trial warnings): every hour, so each learner
// gets theirs at the right local time.
await maintenanceQueue.upsertJobScheduler(
  'journeys',
  { pattern: '3 * * * *' },
  { name: 'journeys' },
);
const notifications = new NotificationsService(
  { db: database.db, now: () => new Date(), env, logger },
  createPushSender(env, logger),
);
const journeys = new JourneyRunner(
  { db: database.db, now: () => new Date(), logger },
  notifications,
);

// Admin campaigns, sent in batches; pause, cancel and the emergency stop apply between batches.
const campaigns = new CampaignsService(
  {
    db: database.db,
    now: () => new Date(),
    logger,
    enqueueCampaign: async () => {
      throw new Error('the worker does not enqueue campaigns');
    },
  },
  // Sending is not an admin action: who pressed Send is already in the audit log.
  { audit: async () => undefined },
  notifications,
);
const campaignWorker = new Worker<CampaignJob>(
  QUEUE_NAMES.campaigns,
  async (job) => {
    const result = await campaigns.run(job.data.campaignId);
    logger.info({ campaignId: job.data.campaignId, ...result }, 'campaign run finished');
  },
  { connection, concurrency: 1 },
);

const maintenanceWorker = new Worker(
  QUEUE_NAMES.maintenance,
  async (job) => {
    if (job.name === 'journeys') {
      logger.info(await journeys.run(), 'journeys done');
      return;
    }
    if (job.name === 'purge-deleted') {
      await purgeDeletedAccounts({ db: database.db, env, now: () => new Date(), logger });
      return;
    }
    const dayAgo = new Date(Date.now() - 86_400_000);
    const weekAgo = new Date(Date.now() - 7 * 86_400_000);
    const otps = await database.db
      .delete(otpCodes)
      .where(lt(otpCodes.createdAt, dayAgo))
      .returning({ id: otpCodes.id });
    const tokens = await database.db
      .delete(refreshTokens)
      .where(
        or(
          lt(refreshTokens.expiresAt, weekAgo),
          and(isNotNull(refreshTokens.revokedAt), lt(refreshTokens.revokedAt, weekAgo)),
        ),
      )
      .returning({ id: refreshTokens.id });
    // Sessions whose learner never joined, and sessions whose agent vanished without reporting.
    const abandoned = await database.db
      .update(conversationSessions)
      .set({ status: 'abandoned', feedbackStatus: 'skipped' })
      .where(
        and(
          eq(conversationSessions.status, 'created'),
          lt(conversationSessions.createdAt, new Date(Date.now() - 30 * 60_000)),
        ),
      )
      .returning({ id: conversationSessions.id });
    const stuck = await database.db
      .update(conversationSessions)
      .set({ status: 'failed', feedbackStatus: 'skipped', endedReason: 'agent_lost' })
      .where(
        and(
          eq(conversationSessions.status, 'active'),
          eq(conversationSessions.mode, 'voice'),
          lt(
            conversationSessions.startedAt,
            new Date(Date.now() - (env.CONVERSATION_MAX_MINUTES + 15) * 60_000),
          ),
        ),
      )
      .returning({ id: conversationSessions.id });
    // Text chats left open: finish them so the learner still gets feedback.
    const idleText = await textChats.closeIdleText();
    // Tests whose session ended without the agent reporting: finish or abandon them.
    const tests = await staleAssessments.closeStale(
      new Date(Date.now() - (env.CONVERSATION_MAX_MINUTES + 15) * 60_000),
    );
    logger.info(
      {
        tests,
        otps: otps.length,
        tokens: tokens.length,
        abandoned: abandoned.length,
        stuck: stuck.length,
        idleText,
      },
      'cleanup done',
    );
  },
  { connection },
);

for (const w of [emailWorker, feedbackWorker, maintenanceWorker, campaignWorker]) {
  w.on('failed', (job, err) => logger.error({ jobId: job?.id, queue: w.name, err }, 'job failed'));
}
logger.info('worker started');

async function shutdown() {
  await Promise.allSettled([
    emailWorker.close(),
    feedbackWorker.close(),
    maintenanceWorker.close(),
    campaignWorker.close(),
    maintenanceQueue.close(),
    feedbackQueue.close(),
  ]);
  await database.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
