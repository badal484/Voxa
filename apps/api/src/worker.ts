import { Queue, Worker } from 'bullmq';
import { lt, or, isNotNull, and } from 'drizzle-orm';
import { loadEnv } from './config/env.js';
import { createDatabase } from './db/client.js';
import { otpCodes, refreshTokens } from './db/schema.js';
import { createMailer } from './infra/mailer.js';
import { bullConnection, QUEUE_NAMES, type EmailJob } from './infra/queues.js';
import { createLogger } from './lib/logger.js';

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

// Housekeeping: delete codes older than a day and refresh tokens dead for over 7 days.
const maintenanceQueue = new Queue(QUEUE_NAMES.maintenance, { connection });
await maintenanceQueue.upsertJobScheduler(
  'cleanup',
  { pattern: '17 * * * *' },
  { name: 'cleanup' },
);
const maintenanceWorker = new Worker(
  QUEUE_NAMES.maintenance,
  async () => {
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
    logger.info({ otps: otps.length, tokens: tokens.length }, 'cleanup done');
  },
  { connection },
);

for (const w of [emailWorker, maintenanceWorker]) {
  w.on('failed', (job, err) => logger.error({ jobId: job?.id, queue: w.name, err }, 'job failed'));
}
logger.info('worker started');

async function shutdown() {
  await Promise.allSettled([
    emailWorker.close(),
    maintenanceWorker.close(),
    maintenanceQueue.close(),
  ]);
  await database.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
