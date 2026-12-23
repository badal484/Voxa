import { Queue, type ConnectionOptions } from 'bullmq';
import type { EmailMessage } from './mailer.js';

export const QUEUE_NAMES = {
  email: 'email',
  feedback: 'feedback',
  maintenance: 'maintenance',
} as const;

export interface FeedbackJob {
  sessionId: string;
  requestId?: string;
}

export const FEEDBACK_ATTEMPTS = 3;

export interface EmailJob {
  message: EmailMessage;
  requestId?: string;
}

/** BullMQ needs its own connections; it is given connection options rather than a shared client. */
export function bullConnection(redisUrl: string): ConnectionOptions {
  const u = new URL(redisUrl);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

export interface Queues {
  email: Queue<EmailJob>;
  feedback: Queue<FeedbackJob>;
  close: () => Promise<void>;
}

export function createQueues(redisUrl: string): Queues {
  const connection = bullConnection(redisUrl);
  const email = new Queue<EmailJob>(QUEUE_NAMES.email, {
    connection,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 2_000 },
      removeOnComplete: 1_000,
      removeOnFail: 5_000,
    },
  });
  const feedback = new Queue<FeedbackJob>(QUEUE_NAMES.feedback, {
    connection,
    defaultJobOptions: {
      attempts: FEEDBACK_ATTEMPTS,
      backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: 1_000,
      removeOnFail: 10_000, // kept for review (dead letters)
    },
  });
  return {
    email,
    feedback,
    close: async () => {
      await Promise.all([email.close(), feedback.close()]);
    },
  };
}
