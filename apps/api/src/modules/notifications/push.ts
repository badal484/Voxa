import type { Messaging } from 'firebase-admin/messaging';
import type { Env } from '../../config/env.js';
import type { Logger } from '../../lib/logger.js';

export interface PushMessage {
  title: string;
  body: string;
  deepLink: string | null;
  notificationId: string;
  /** Android notification channel (Reminders, Progress, Offers, Account). */
  channel: string;
}

export interface PushResult {
  token: string;
  ok: boolean;
  /** The token is dead (app uninstalled or token rotated): stop using it. */
  invalid: boolean;
  error?: string;
}

export interface PushSender {
  send(tokens: string[], message: PushMessage): Promise<PushResult[]>;
}

/** Development: writes pushes to the log instead of sending them. */
export class LogPushSender implements PushSender {
  constructor(private readonly logger: Logger) {}
  async send(tokens: string[], message: PushMessage): Promise<PushResult[]> {
    this.logger.info({ devices: tokens.length, title: message.title }, 'push (log only)');
    return tokens.map((token) => ({ token, ok: true, invalid: false }));
  }
}

const DEAD_TOKEN = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

/** Firebase Cloud Messaging (Android, and iOS through APNs). */
export class FcmPushSender implements PushSender {
  private messaging: Promise<Messaging>;

  constructor(serviceAccountJson: string) {
    this.messaging = (async () => {
      const { cert, getApps, initializeApp } = await import('firebase-admin/app');
      const { getMessaging } = await import('firebase-admin/messaging');
      const app =
        getApps()[0] ??
        initializeApp({ credential: cert(JSON.parse(serviceAccountJson) as object) });
      return getMessaging(app);
    })();
  }

  async send(tokens: string[], m: PushMessage): Promise<PushResult[]> {
    if (tokens.length === 0) return [];
    const messaging = await this.messaging;
    const data: Record<string, string> = { notificationId: m.notificationId };
    if (m.deepLink) data.deepLink = m.deepLink;
    const res = await messaging.sendEach(
      tokens.map((token) => ({
        token,
        notification: { title: m.title, body: m.body },
        data,
        android: { priority: 'high' as const, notification: { channelId: m.channel } },
        apns: { payload: { aps: { sound: 'default' } } },
      })),
    );
    return res.responses.map((r, i) => ({
      token: tokens[i]!,
      ok: r.success,
      invalid: !r.success && DEAD_TOKEN.has(r.error?.code ?? ''),
      ...(r.error ? { error: r.error.code } : {}),
    }));
  }
}

export function createPushSender(env: Env, logger: Logger): PushSender {
  return env.PUSH_PROVIDER === 'fcm' && env.FIREBASE_SERVICE_ACCOUNT
    ? new FcmPushSender(env.FIREBASE_SERVICE_ACCOUNT)
    : new LogPushSender(logger);
}
