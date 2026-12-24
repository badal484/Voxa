import {
  isMinor,
  MARKETING_CATEGORIES,
  NOTIFICATION_CATEGORIES,
  type Inbox,
  type NotificationCategory,
  type NotificationPreferences,
  type RegisterDeviceBody,
  type UpdatePreferencesBody,
} from '@voxa/shared';
import { and, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import {
  deviceTokens,
  learnerProfiles,
  notificationPreferences,
  notifications,
  users,
  type StoredCategoryPreference,
} from '../../db/schema.js';
import { sha256 } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { safeTimeZone } from '../billing/billing.service.js';
import { decide, holdoutBucket, type GateDecision } from './gatekeeper.js';
import type { PushSender } from './push.js';
import { TEMPLATES, type Rendered, type TemplateKey } from './templates.js';

const INBOX_DAYS = 30;

const CHANNEL: Record<NotificationCategory, string> = {
  account: 'account',
  reminders: 'reminders',
  progress: 'progress',
  coach: 'progress',
  product: 'offers',
  offers: 'offers',
};

export function defaultPreferences(): NotificationPreferences {
  return {
    categories: Object.fromEntries(
      NOTIFICATION_CATEGORIES.map((c) => [c, { push: true, email: true }]),
    ) as NotificationPreferences['categories'],
    quietStart: '22:00',
    quietEnd: '08:00',
    reminderTime: null,
    marketingConsent: false,
  };
}

/** HH:MM in a time zone. */
export function localTime(at: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
}

export interface NotifyRequest {
  templateKey: TemplateKey;
  vars?: Record<string, string | number>;
  /** Same key for the same learner = sent at most once. */
  dedupeKey: string;
  campaignId?: string;
  /** Wait for the learner's daytime instead of sending in quiet hours. */
  deferrable?: boolean;
  /** Overrides the template's category (campaigns choose theirs). */
  category?: NotificationCategory;
}

export type NotifyOutcome =
  | { status: 'sent'; id: string; pushed: boolean }
  | { status: 'suppressed' | 'deferred'; reason: string }
  | { status: 'duplicate' };

export class NotificationsService {
  constructor(
    private readonly deps: Pick<Deps, 'db' | 'now' | 'env' | 'logger'>,
    private readonly push: PushSender,
  ) {}

  // ─── Devices ──────────────────────────────────────────────────────────────

  /** Registers (or moves) a push token; also keeps the learner's time zone current. */
  async registerDevice(userId: string, body: RegisterDeviceBody): Promise<{ deviceId: string }> {
    const { db, now } = this.deps;
    const at = now();
    const tokenHash = sha256(body.token);
    const id = newId();
    const [row] = await db
      .insert(deviceTokens)
      .values({
        id,
        userId,
        platform: body.platform,
        token: body.token,
        tokenHash,
        appVersion: body.appVersion ?? null,
        locale: body.locale ?? null,
        localReminders: body.localReminders ?? false,
        lastSeenAt: at,
      })
      .onConflictDoUpdate({
        target: deviceTokens.tokenHash,
        // A shared phone: the token now belongs to whoever signed in last.
        set: {
          userId,
          platform: body.platform,
          appVersion: body.appVersion ?? null,
          locale: body.locale ?? null,
          localReminders: body.localReminders ?? false,
          lastSeenAt: at,
          invalidAt: null,
        },
      })
      .returning({ id: deviceTokens.id });
    if (body.timezone && safeTimeZone(body.timezone) === body.timezone) {
      await db
        .update(learnerProfiles)
        .set({ timezone: body.timezone })
        .where(eq(learnerProfiles.userId, userId));
    }
    return { deviceId: row?.id ?? id };
  }

  async unregisterDevice(userId: string, deviceId: string): Promise<void> {
    await this.deps.db
      .delete(deviceTokens)
      .where(and(eq(deviceTokens.id, deviceId), eq(deviceTokens.userId, userId)));
  }

  // ─── Preferences ──────────────────────────────────────────────────────────

  async preferences(userId: string): Promise<NotificationPreferences> {
    const [row] = await this.deps.db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId));
    const d = defaultPreferences();
    if (!row) return d;
    return {
      categories: { ...d.categories, ...row.categories } as NotificationPreferences['categories'],
      quietStart: row.quietStart,
      quietEnd: row.quietEnd,
      reminderTime: row.reminderTime,
      marketingConsent: row.marketingConsent,
    };
  }

  async updatePreferences(
    userId: string,
    body: UpdatePreferencesBody,
  ): Promise<NotificationPreferences> {
    const current = await this.preferences(userId);
    const categories: Record<string, StoredCategoryPreference> = { ...current.categories };
    for (const [k, v] of Object.entries(body.categories ?? {})) {
      const base = categories[k] ?? { push: true, email: true };
      categories[k] = { push: v.push ?? base.push, email: v.email ?? base.email };
    }
    categories.account = { push: true, email: true }; // can't be switched off
    const next = {
      categories,
      quietStart: body.quietStart ?? current.quietStart,
      quietEnd: body.quietEnd ?? current.quietEnd,
      reminderTime: body.reminderTime !== undefined ? body.reminderTime : current.reminderTime,
      marketingConsent: body.marketingConsent ?? current.marketingConsent,
    };
    const at = this.deps.now();
    const consentChanged = next.marketingConsent !== current.marketingConsent;
    await this.deps.db
      .insert(notificationPreferences)
      .values({ userId, ...next, marketingConsentAt: consentChanged ? at : null, updatedAt: at })
      .onConflictDoUpdate({
        target: notificationPreferences.userId,
        set: { ...next, updatedAt: at, ...(consentChanged ? { marketingConsentAt: at } : {}) },
      });
    return this.preferences(userId);
  }

  // ─── Inbox ────────────────────────────────────────────────────────────────

  async inbox(userId: string): Promise<Inbox> {
    const { db, now } = this.deps;
    const since = new Date(now().getTime() - INBOX_DAYS * 86_400_000);
    const where = and(
      eq(notifications.userId, userId),
      eq(notifications.inInbox, true),
      eq(notifications.status, 'sent'),
      gt(notifications.createdAt, since),
    );
    const [rows, [unread]] = await Promise.all([
      db.select().from(notifications).where(where).orderBy(desc(notifications.createdAt)).limit(50),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(notifications)
        .where(and(where, isNull(notifications.readAt))),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        category: r.category as NotificationCategory,
        title: r.title,
        body: r.body,
        deepLink: r.deepLink,
        createdAt: r.createdAt.toISOString(),
        readAt: r.readAt?.toISOString() ?? null,
      })),
      unread: unread?.n ?? 0,
    };
  }

  /** Read on one device = read everywhere. `opened` also records that the push was tapped. */
  async markRead(userId: string, id: string | 'all', opened = false): Promise<void> {
    const at = this.deps.now();
    const updated = await this.deps.db
      .update(notifications)
      .set({
        readAt: sql`coalesce(${notifications.readAt}, ${at.toISOString()}::timestamptz)`,
        ...(opened ? { openedAt: at } : {}),
      })
      .where(
        and(eq(notifications.userId, userId), ...(id === 'all' ? [] : [eq(notifications.id, id)])),
      )
      .returning({ id: notifications.id });
    if (id !== 'all' && updated.length === 0)
      throw new AppError('NOT_FOUND', 'Notification not found');
  }

  // ─── Sending ──────────────────────────────────────────────────────────────

  /**
   * The one way a message reaches a learner: gatekeeper, inbox record (deduplicated), push to
   * every live device, dead-token cleanup. Never throws for delivery problems.
   */
  async notify(userId: string, req: NotifyRequest): Promise<NotifyOutcome> {
    const template = TEMPLATES[req.templateKey];
    return this.deliver(
      userId,
      req,
      template.render(req.vars ?? {}),
      req.category ?? template.category,
    );
  }

  /** Free text (campaigns, one-off messages from the team). */
  async notifyText(
    userId: string,
    req: Omit<NotifyRequest, 'templateKey'> & { category: NotificationCategory },
    content: Rendered,
  ): Promise<NotifyOutcome> {
    return this.deliver(userId, { ...req, templateKey: 'campaign' }, content, req.category);
  }

  private async deliver(
    userId: string,
    req: NotifyRequest,
    content: Rendered,
    category: NotificationCategory,
  ): Promise<NotifyOutcome> {
    const { db, now, env, logger } = this.deps;
    const at = now();

    const [user] = await db
      .select({
        status: users.status,
        ageBand: learnerProfiles.ageBand,
        timezone: learnerProfiles.timezone,
      })
      .from(users)
      .leftJoin(learnerProfiles, eq(learnerProfiles.userId, users.id))
      .where(eq(users.id, userId));
    if (!user || user.status !== 'active')
      return { status: 'suppressed', reason: 'inactive_account' };

    const [existing] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.dedupeKey, req.dedupeKey)));
    if (existing) return { status: 'duplicate' };

    const tz = safeTimeZone(user.timezone);
    const prefs = await this.preferences(userId);
    const devices = await db
      .select({ id: deviceTokens.id, token: deviceTokens.token })
      .from(deviceTokens)
      .where(and(eq(deviceTokens.userId, userId), isNull(deviceTokens.invalidAt)));
    const counts = await this.recentCounts(userId, tz, at);

    const decision: GateDecision = decide({
      category,
      pushEnabled: prefs.categories[category]?.push ?? true,
      marketingConsent: prefs.marketingConsent,
      teen: isMinor(user.ageBand),
      holdout: holdoutBucket(userId) < env.NOTIFICATION_HOLDOUT_PERCENT,
      localTime: localTime(at, tz),
      quietStart: prefs.quietStart,
      quietEnd: prefs.quietEnd,
      deferrable: req.deferrable ?? false,
      hasDevice: devices.length > 0,
      ...counts,
    });
    if (decision.action === 'defer') return { status: 'deferred', reason: decision.reason };

    const id = newId();
    const sent = decision.action === 'send';
    const inserted = await db
      .insert(notifications)
      .values({
        id,
        userId,
        category,
        templateKey: req.templateKey,
        campaignId: req.campaignId ?? null,
        dedupeKey: req.dedupeKey,
        title: content.title.slice(0, 120),
        body: content.body.slice(0, 400),
        deepLink: content.deepLink,
        status: sent ? 'sent' : 'suppressed',
        suppressedReason: sent ? (decision.note ?? null) : decision.reason,
        inInbox: sent && decision.inbox,
        createdAt: at,
      })
      .onConflictDoNothing()
      .returning({ id: notifications.id });
    if (inserted.length === 0) return { status: 'duplicate' };
    if (decision.action === 'suppress') return { status: 'suppressed', reason: decision.reason };
    if (!decision.push) return { status: 'sent', id, pushed: false };

    try {
      const results = await this.push.send(
        devices.map((d) => d.token),
        { ...content, notificationId: id, channel: CHANNEL[category] },
      );
      const dead = results.filter((r) => r.invalid).map((r) => sha256(r.token));
      if (dead.length > 0) {
        await db
          .update(deviceTokens)
          .set({ invalidAt: at })
          .where(inArray(deviceTokens.tokenHash, dead));
      }
      const pushed = results.some((r) => r.ok);
      await db
        .update(notifications)
        .set({
          pushed,
          ...(pushed ? {} : { error: results.find((r) => r.error)?.error ?? 'no_live_device' }),
        })
        .where(eq(notifications.id, id));
      return { status: 'sent', id, pushed };
    } catch (err) {
      // The inbox copy is already there; the learner still sees the message in the app.
      logger.warn({ err, userId, template: req.templateKey }, 'push failed');
      await db
        .update(notifications)
        .set({ error: err instanceof Error ? err.message.slice(0, 300) : 'push failed' })
        .where(eq(notifications.id, id));
      return { status: 'sent', id, pushed: false };
    }
  }

  private async recentCounts(userId: string, tz: string, at: Date) {
    const day = sql`(${notifications.createdAt} at time zone ${tz})::date = (${at.toISOString()}::timestamptz at time zone ${tz})::date`;
    const week = sql`${notifications.createdAt} > ${new Date(at.getTime() - 7 * 86_400_000).toISOString()}::timestamptz`;
    const twoDays = sql`${notifications.createdAt} > ${new Date(at.getTime() - 2 * 86_400_000).toISOString()}::timestamptz`;
    const marketing = inArray(notifications.category, [...MARKETING_CATEGORIES]);
    const [row] = await this.deps.db
      .select({
        pushesToday: sql<number>`count(*) filter (where ${day})::int`,
        marketingToday: sql<number>`count(*) filter (where ${day} and ${marketing})::int`,
        marketingThisWeek: sql<number>`count(*) filter (where ${week} and ${marketing})::int`,
        remindersLast2Days: sql<number>`count(*) filter (where ${twoDays} and ${notifications.category} = 'reminders')::int`,
      })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, userId),
          eq(notifications.pushed, true),
          ne(notifications.category, 'account'),
          week,
        ),
      );
    const last = await this.deps.db
      .select({ openedAt: notifications.openedAt })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, userId),
          eq(notifications.pushed, true),
          ne(notifications.category, 'account'),
        ),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(5);
    let ignoredInARow = 0;
    for (const n of last) {
      if (n.openedAt) break;
      ignoredInARow++;
    }
    return {
      pushesToday: row?.pushesToday ?? 0,
      marketingToday: row?.marketingToday ?? 0,
      marketingThisWeek: row?.marketingThisWeek ?? 0,
      remindersLast2Days: row?.remindersLast2Days ?? 0,
      ignoredInARow,
    };
  }
}
