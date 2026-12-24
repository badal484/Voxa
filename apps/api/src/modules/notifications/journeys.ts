import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import {
  assessments,
  conversationSessions,
  learnerProfiles,
  notebookCards,
  offers,
  deviceTokens,
  streakFreezes,
  subscriptions,
  supportMessages,
  supportTickets,
  userOffers,
  users,
} from '../../db/schema.js';
import { localDay, streakWithFreezes } from '../../lib/days.js';
import { safeTimeZone } from '../billing/billing.service.js';
import type { NotificationsService, NotifyRequest } from './notifications.service.js';

const DAY_MS = 86_400_000;
const DEFAULT_REMINDER_HOUR = 19;
/** Streak protection goes out two hours before the learner's evening quiet time. */
const STREAK_HOUR = 20;
const LAPSED_DAYS = [3, 7, 14, 30, 60, 90];
const CHECKIN_DAYS = 14;
const TRIAL_WARNING_MS = 2 * DAY_MS;

export interface JourneySnapshot {
  userId: string;
  name: string | null;
  createdAt: Date;
  localDate: string;
  localHour: number;
  reminderHour: number;
  dailyMinutes: number;
  lastPracticeAt: Date | null;
  lastPracticeDate: string | null;
  practisedToday: boolean;
  streak: number;
  reviewsDue: number;
  focus: string | null;
  lastAssessment: { id: string; completedAt: Date } | null;
  trials: { id: string; expiresAt: Date }[];
  billingIssues: { id: string; expiresAt: Date | null }[];
  /** Unread team replies to the learner's help requests (latest message of each). */
  supportReplies: { messageId: string; number: number }[];
  /** Offers given to the learner but never seen or announced (e.g. held back overnight). */
  pendingOffers: { id: string; title: string; label: string }[];
  /** A phone of theirs schedules the daily reminder itself (so the server doesn't send it). */
  localReminders: boolean;
}

const daysBetween = (a: Date, b: Date) => Math.floor((b.getTime() - a.getTime()) / DAY_MS);

/**
 * Which automatic messages are due for one learner this hour, most important first. Pure: the
 * runner gathers the snapshot, the gatekeeper and dedupe keys make repeats harmless.
 */
export function journeyMessages(s: JourneySnapshot, now: Date): NotifyRequest[] {
  const out: NotifyRequest[] = [];
  const dateLabel = (d: Date) =>
    d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

  // Support replies sent during quiet hours were held back; announce them now (once each).
  for (const r of s.supportReplies) {
    out.push({
      templateKey: 'support_reply',
      vars: { number: r.number },
      dedupeKey: `support_reply:${r.messageId}`,
      deferrable: true,
    });
  }

  // Account: honest warnings, required for trust (and by store guidelines).
  for (const t of s.trials) {
    const left = t.expiresAt.getTime() - now.getTime();
    if (left > 0 && left <= TRIAL_WARNING_MS) {
      out.push({
        templateKey: 'trial_ending',
        vars: { date: dateLabel(t.expiresAt) },
        dedupeKey: `trial_ending:${t.id}`,
        deferrable: true,
      });
    }
  }
  for (const b of s.billingIssues) {
    out.push({
      templateKey: 'billing_issue',
      dedupeKey: `billing_issue:${b.id}:${b.expiresAt?.toISOString().slice(0, 10) ?? 'open'}`,
      deferrable: true,
    });
  }

  if (s.localHour === s.reminderHour) {
    const vars = { name: s.name ?? '', minutes: s.dailyMinutes, focus: s.focus ?? '' };
    if (!s.lastPracticeAt) {
      const age = daysBetween(s.createdAt, now);
      if (age >= 1 && age <= 2) {
        out.push({
          templateKey: 'onboarding_first_session',
          vars,
          dedupeKey: 'onboarding:first',
          deferrable: true,
        });
      }
    } else if (!s.practisedToday && daysBetween(s.lastPracticeAt, now) <= 2 && !s.localReminders) {
      out.push(
        s.reviewsDue >= 3
          ? {
              templateKey: 'review_due',
              vars: { count: s.reviewsDue },
              dedupeKey: `daily:${s.localDate}`,
              deferrable: true,
            }
          : {
              templateKey: 'daily_reminder',
              vars,
              dedupeKey: `daily:${s.localDate}`,
              deferrable: true,
            },
      );
    }

    // Lapsed: decreasing frequency, then silence after 90 days.
    const since = s.lastPracticeAt ?? s.createdAt;
    const idle = daysBetween(since, now);
    if (LAPSED_DAYS.includes(idle) && !s.practisedToday) {
      out.push({
        templateKey: 'lapsed',
        vars: { name: s.name ?? '', days: idle },
        dedupeKey: `lapsed:${idle}:${s.lastPracticeDate ?? 'never'}`,
        deferrable: true,
      });
    }

    if (s.lastAssessment && daysBetween(s.lastAssessment.completedAt, now) >= CHECKIN_DAYS) {
      out.push({
        templateKey: 'checkin_due',
        dedupeKey: `checkin:${s.lastAssessment.id}`,
        deferrable: true,
      });
    }
  }

  if (s.localHour === STREAK_HOUR && s.streak >= 3 && !s.practisedToday) {
    out.push({
      templateKey: 'streak_protect',
      vars: { streak: s.streak },
      dedupeKey: `streak:${s.localDate}`,
      deferrable: true,
    });
  }

  // Last, so the learner's own reminders come first: an offer that arrived during quiet hours.
  // The gatekeeper still applies consent, teen mode and the marketing caps.
  for (const o of s.pendingOffers) {
    out.push({
      templateKey: 'offer_available',
      vars: { title: o.title, label: o.label },
      dedupeKey: `offer:${o.id}`,
      deferrable: true,
    });
  }
  return out;
}

/** The hour a learner usually starts practising (median of the last 14 days), if known. */
export function usualHour(starts: readonly Date[], tz: string): number | null {
  if (starts.length < 3) return null;
  const hours = starts
    .map((d) =>
      Number(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: tz,
          hour: '2-digit',
          hourCycle: 'h23',
        }).format(d),
      ),
    )
    .sort((a, b) => a - b);
  return hours[Math.floor(hours.length / 2)] ?? null;
}

export function localHourOf(at: Date, tz: string): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(
      at,
    ),
  );
}

/** Runs every hour in the worker: builds each learner's snapshot and sends what is due. */
export class JourneyRunner {
  constructor(
    private readonly deps: Pick<Deps, 'db' | 'now' | 'logger'>,
    private readonly notifications: Pick<NotificationsService, 'notify' | 'preferences'>,
  ) {}

  async run(batchSize = 500): Promise<{ learners: number; sent: number }> {
    const { db } = this.deps;
    let cursor = '00000000-0000-0000-0000-000000000000';
    let learners = 0;
    let sent = 0;
    for (;;) {
      const batch = await db
        .select({
          id: users.id,
          createdAt: users.createdAt,
          name: learnerProfiles.displayName,
          timezone: learnerProfiles.timezone,
          dailyMinutes: learnerProfiles.dailyMinutes,
        })
        .from(users)
        .innerJoin(learnerProfiles, eq(learnerProfiles.userId, users.id))
        .where(
          and(
            eq(users.status, 'active'),
            isNotNull(learnerProfiles.onboardingCompletedAt),
            gt(users.id, cursor),
          ),
        )
        .orderBy(asc(users.id))
        .limit(batchSize);
      if (batch.length === 0) break;
      for (const u of batch) {
        learners++;
        try {
          sent += await this.runFor(u);
        } catch (err) {
          this.deps.logger.error({ err, userId: u.id }, 'journey failed for learner');
        }
      }
      cursor = batch.at(-1)!.id;
    }
    return { learners, sent };
  }

  private async runFor(u: {
    id: string;
    createdAt: Date;
    name: string | null;
    timezone: string | null;
    dailyMinutes: number | null;
  }): Promise<number> {
    const snapshot = await this.snapshot(u);
    let sent = 0;
    let optionalSent = false;
    for (const req of journeyMessages(snapshot, this.deps.now())) {
      const account =
        req.templateKey === 'trial_ending' ||
        req.templateKey === 'billing_issue' ||
        req.templateKey === 'support_reply';
      // At most one optional message per learner per hour; the gatekeeper caps the day.
      if (!account && optionalSent) break;
      const outcome = await this.notifications.notify(u.id, req);
      if (outcome.status === 'sent') {
        sent++;
        if (!account) optionalSent = true;
      }
    }
    return sent;
  }

  async snapshot(u: {
    id: string;
    createdAt: Date;
    name: string | null;
    timezone: string | null;
    dailyMinutes: number | null;
  }): Promise<JourneySnapshot> {
    const { db, now } = this.deps;
    const at = now();
    const tz = safeTimeZone(u.timezone);
    const recent = await db
      .select({
        startedAt: conversationSessions.startedAt,
        createdAt: conversationSessions.createdAt,
      })
      .from(conversationSessions)
      .where(
        and(
          eq(conversationSessions.userId, u.id),
          eq(conversationSessions.status, 'completed'),
          gte(conversationSessions.createdAt, new Date(at.getTime() - 60 * DAY_MS)),
        ),
      )
      .orderBy(desc(conversationSessions.createdAt));
    const [last] = await db
      .select({ at: conversationSessions.createdAt })
      .from(conversationSessions)
      .where(
        and(eq(conversationSessions.userId, u.id), eq(conversationSessions.status, 'completed')),
      )
      .orderBy(desc(conversationSessions.createdAt))
      .limit(1);
    const [due] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(notebookCards)
      .where(
        and(
          eq(notebookCards.userId, u.id),
          isNull(notebookCards.beatenAt),
          lte(notebookCards.dueAt, at),
        ),
      );
    const [assessment] = await db
      .select({ id: assessments.id, completedAt: assessments.completedAt })
      .from(assessments)
      .where(and(eq(assessments.userId, u.id), eq(assessments.status, 'completed')))
      .orderBy(desc(assessments.completedAt))
      .limit(1);
    const subs = await db
      .select({
        id: subscriptions.id,
        status: subscriptions.status,
        expiresAt: subscriptions.expiresAt,
        willRenew: subscriptions.willRenew,
      })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, u.id),
          inArray(subscriptions.status, ['trial', 'billing_issue']),
        ),
      );
    const prefs = await this.notifications.preferences(u.id);
    // The newest team message of each unread request (one notice per reply, deduped by id).
    const teamMessages = await db
      .select({ number: supportTickets.number, messageId: supportMessages.id })
      .from(supportMessages)
      .innerJoin(supportTickets, eq(supportTickets.id, supportMessages.ticketId))
      .where(
        and(
          eq(supportTickets.userId, u.id),
          eq(supportTickets.learnerUnread, true),
          eq(supportTickets.lastFrom, 'team'),
          eq(supportMessages.author, 'team'),
          gte(supportMessages.createdAt, new Date(at.getTime() - 7 * DAY_MS)),
        ),
      )
      .orderBy(desc(supportMessages.createdAt));
    // Offers handed out (for example on a lapsed subscription) that the learner hasn't seen.
    const pendingOffers = await db
      .select({ id: userOffers.id, title: offers.title, label: offers.label })
      .from(userOffers)
      .innerJoin(offers, eq(offers.id, userOffers.offerId))
      .where(
        and(
          eq(userOffers.userId, u.id),
          eq(userOffers.status, 'available'),
          gte(userOffers.availableAt, new Date(at.getTime() - 2 * DAY_MS)),
          sql`(${userOffers.expiresAt} is null or ${userOffers.expiresAt} > ${at.toISOString()}::timestamptz)`,
          eq(offers.status, 'active'),
          gt(offers.endsAt, at),
        ),
      );
    const seen = new Set<number>();
    const replies = teamMessages.filter((m) => !seen.has(m.number) && seen.add(m.number));

    const [local] = await db
      .select({ id: deviceTokens.id })
      .from(deviceTokens)
      .where(
        and(
          eq(deviceTokens.userId, u.id),
          eq(deviceTokens.localReminders, true),
          isNull(deviceTokens.invalidAt),
          gte(deviceTokens.lastSeenAt, new Date(at.getTime() - 14 * DAY_MS)),
        ),
      )
      .limit(1);
    const practiceTimes = recent.map((r) => r.createdAt);
    // Days a freeze covered keep the streak alive here too (the app applies freezes).
    const frozen = await db
      .select({ day: streakFreezes.day })
      .from(streakFreezes)
      .where(eq(streakFreezes.userId, u.id));
    const lastPracticeAt = last?.at ?? null;
    const starts = recent
      .filter((r) => r.startedAt && r.startedAt.getTime() > at.getTime() - 14 * DAY_MS)
      .map((r) => r.startedAt!);
    const reminderHour = prefs.reminderTime
      ? Number(prefs.reminderTime.slice(0, 2))
      : (usualHour(starts, tz) ?? DEFAULT_REMINDER_HOUR);
    const today = localDay(at, tz);
    return {
      userId: u.id,
      name: u.name,
      createdAt: u.createdAt,
      localDate: today,
      localHour: localHourOf(at, tz),
      reminderHour,
      dailyMinutes: u.dailyMinutes ?? 10,
      lastPracticeAt,
      lastPracticeDate: lastPracticeAt ? localDay(lastPracticeAt, tz) : null,
      practisedToday: practiceTimes.some((t) => localDay(t, tz) === today),
      streak: streakWithFreezes(
        new Set(practiceTimes.map((t) => localDay(t, tz))),
        new Set(frozen.map((f) => f.day)),
        localDay(at, tz),
      ),
      reviewsDue: due?.n ?? 0,
      focus: null,
      lastAssessment: assessment?.completedAt
        ? { id: assessment.id, completedAt: assessment.completedAt }
        : null,
      trials: subs
        .filter((s) => s.status === 'trial' && s.willRenew && s.expiresAt)
        .map((s) => ({ id: s.id, expiresAt: s.expiresAt! })),
      billingIssues: subs
        .filter((s) => s.status === 'billing_issue' && (!s.expiresAt || s.expiresAt > at))
        .map((s) => ({ id: s.id, expiresAt: s.expiresAt })),
      supportReplies: replies,
      pendingOffers,
      localReminders: !!local,
    };
  }
}
