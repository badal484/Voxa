import {
  ASSESSMENT_KINDS,
  PLAN_LIMITS,
  planRank,
  type Entitlement,
  type PaidPlan,
  type Plan,
  type RedeemCodeResponse,
  type Store,
} from '@voxa/shared';
import { and, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import {
  conversationSessions,
  entitlementGrants,
  learnerProfiles,
  promoCodes,
  promoRedemptions,
  subscriptions,
  users,
  webhookEvents,
  type SubscriptionRow,
} from '../../db/schema.js';
import { safeEqualHex, sha256 } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import type { DbLike } from '../learning/learning.service.js';
import {
  changeFor,
  planFor,
  productsFromSubscriber,
  revenueCatSubscriberSchema,
  toStore,
  type RevenueCatEvent,
  type SubscriptionChange,
} from './revenuecat.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 86_400_000;

export type GrantReason = (typeof entitlementGrants.$inferInsert)['reason'];

/** What other modules hear when a learner's subscription changes (offers, notifications). */
export interface BillingEvent {
  userId: string;
  type: string;
  plan: PaidPlan;
  status: SubscriptionChange['status'];
  periodType: string | null;
  offeringId: string | null;
  at: Date;
}
export type BillingListener = (e: BillingEvent) => Promise<void>;

/** A valid IANA zone for SQL `AT TIME ZONE`, or UTC. */
export function safeTimeZone(tz: string | null | undefined): string {
  if (!tz) return 'UTC';
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

interface ActiveAccess {
  plan: Plan;
  status: Entitlement['status'];
  store: Store | null;
  expiresAt: Date | null;
  willRenew: boolean;
}

/** The best access among store subscriptions and grants (highest plan, then latest end). */
export function bestAccess(
  subs: readonly Pick<SubscriptionRow, 'plan' | 'status' | 'store' | 'expiresAt' | 'willRenew'>[],
  grants: readonly { plan: string; expiresAt: Date }[],
  now: Date,
): ActiveAccess {
  let best: ActiveAccess = {
    plan: 'free',
    status: 'none',
    store: null,
    expiresAt: null,
    willRenew: false,
  };
  const better = (plan: Plan, expiresAt: Date | null) =>
    planRank(plan) > planRank(best.plan) ||
    (planRank(plan) === planRank(best.plan) &&
      (expiresAt === null ||
        (best.expiresAt !== null && expiresAt.getTime() > best.expiresAt.getTime())));

  for (const s of subs) {
    if (s.status === 'expired') continue;
    if (s.expiresAt && s.expiresAt <= now) continue;
    const plan = s.plan as Plan;
    if (!better(plan, s.expiresAt)) continue;
    const status: Entitlement['status'] =
      s.status === 'billing_issue'
        ? 'billing_issue'
        : !s.willRenew
          ? 'cancelled_active'
          : s.status === 'trial'
            ? 'trial'
            : 'active';
    best = {
      plan,
      status,
      store: s.store as Store,
      expiresAt: s.expiresAt,
      willRenew: s.willRenew,
    };
  }
  for (const g of grants) {
    if (g.expiresAt <= now) continue;
    const plan = g.plan as Plan;
    // A store subscription of the same plan wins: it carries renewal information.
    if (planRank(plan) <= planRank(best.plan) && best.store !== null) continue;
    if (!better(plan, g.expiresAt)) continue;
    best = {
      plan,
      status: 'granted',
      store: 'promotional',
      expiresAt: g.expiresAt,
      willRenew: false,
    };
  }
  return best;
}

/**
 * Grants in force now, with back-to-back grants of the same plan joined, so a learner who
 * redeemed two codes sees one end date: when access really ends.
 */
export function mergeGrants(
  grants: readonly { plan: string; startsAt: Date; expiresAt: Date }[],
  now: Date,
): { plan: string; expiresAt: Date }[] {
  const out: { plan: string; expiresAt: Date }[] = [];
  const byPlan = new Map<string, { startsAt: Date; expiresAt: Date }[]>();
  for (const g of grants) byPlan.set(g.plan, [...(byPlan.get(g.plan) ?? []), g]);
  for (const [plan, list] of byPlan) {
    list.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    let end: Date | null = null;
    for (const g of list) {
      if (end === null) {
        if (g.startsAt <= now && g.expiresAt > now) end = g.expiresAt;
      } else if (g.startsAt <= end && g.expiresAt > end) {
        end = g.expiresAt;
      }
    }
    if (end) out.push({ plan, expiresAt: end });
  }
  return out;
}

export class BillingService {
  private listeners: BillingListener[] = [];

  constructor(
    private readonly deps: Pick<Deps, 'db' | 'now' | 'env' | 'logger'>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  onChange(listener: BillingListener) {
    this.listeners.push(listener);
  }

  private async emit(e: BillingEvent) {
    for (const l of this.listeners) {
      try {
        await l(e);
      } catch (err) {
        this.deps.logger.error({ err, userId: e.userId, type: e.type }, 'billing listener failed');
      }
    }
  }

  async access(userId: string, db: DbLike = this.deps.db): Promise<ActiveAccess> {
    const now = this.deps.now();
    const [subs, grants] = await Promise.all([
      db.select().from(subscriptions).where(eq(subscriptions.userId, userId)),
      db
        .select({
          plan: entitlementGrants.plan,
          startsAt: entitlementGrants.startsAt,
          expiresAt: entitlementGrants.expiresAt,
        })
        .from(entitlementGrants)
        .where(
          and(
            eq(entitlementGrants.userId, userId),
            isNull(entitlementGrants.revokedAt),
            gt(entitlementGrants.expiresAt, now),
          ),
        ),
    ]);
    return bestAccess(subs, mergeGrants(grants, now), now);
  }

  /** Minutes of practice conversation today (the learner's day), counting a call in progress. */
  async talkMinutesToday(userId: string): Promise<number> {
    const { db, now } = this.deps;
    const at = now();
    const [profile] = await db
      .select({ timezone: learnerProfiles.timezone })
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, userId));
    const tz = safeTimeZone(profile?.timezone);
    const [row] = await db
      .select({
        seconds: sql<number>`coalesce(sum(
          case
            when ${conversationSessions.status} = 'active' and ${conversationSessions.startedAt} is not null
              then least(
                extract(epoch from (${at.toISOString()}::timestamptz - ${conversationSessions.startedAt})),
                coalesce(${conversationSessions.maxMinutes}, 60) * 60
              )
            else coalesce(${conversationSessions.durationSeconds}, 0)
          end), 0)::float`,
      })
      .from(conversationSessions)
      .where(
        and(
          eq(conversationSessions.userId, userId),
          inArray(conversationSessions.status, ['active', 'completed', 'failed']),
          sql`${conversationSessions.scenarioId} not in (${sql.join(
            ASSESSMENT_KINDS.map((k) => sql`${k}`),
            sql`, `,
          )})`,
          sql`(${conversationSessions.createdAt} at time zone ${tz})::date = (${at.toISOString()}::timestamptz at time zone ${tz})::date`,
        ),
      );
    return Math.round(((row?.seconds ?? 0) / 60) * 10) / 10;
  }

  async entitlement(userId: string): Promise<Entitlement> {
    const [access, used] = await Promise.all([this.access(userId), this.talkMinutesToday(userId)]);
    const limit = PLAN_LIMITS[access.plan].dailyTalkMinutes;
    return {
      plan: access.plan,
      status: access.status,
      store: access.store,
      expiresAt: access.expiresAt?.toISOString() ?? null,
      willRenew: access.willRenew,
      usage: {
        talkMinutesToday: used,
        dailyTalkMinutes: limit,
        remainingMinutes: Math.max(0, Math.round((limit - used) * 10) / 10),
      },
    };
  }

  /**
   * Checked before a practice conversation starts. Returns the minutes the call may last; throws
   * PLAN_LIMIT_REACHED (the app shows the paywall) when less than a minute is left today.
   */
  async allowance(userId: string): Promise<{ plan: Plan; minutes: number }> {
    const e = await this.entitlement(userId);
    if (e.usage.remainingMinutes < 1) {
      throw new AppError(
        'PLAN_LIMIT_REACHED',
        e.plan === 'free'
          ? "You've used today's free practice. Upgrade to keep talking, or come back tomorrow."
          : "You've reached today's fair-use limit. See you tomorrow!",
        { plan: e.plan, dailyTalkMinutes: e.usage.dailyTalkMinutes },
      );
    }
    return { plan: e.plan, minutes: Math.floor(e.usage.remainingMinutes) };
  }

  // ─── RevenueCat ───────────────────────────────────────────────────────────

  private async resolveUser(ids: readonly (string | null | undefined)[]): Promise<string | null> {
    const candidates = [...new Set(ids.filter((i): i is string => !!i && UUID.test(i)))];
    if (candidates.length === 0) return null;
    const rows = await this.deps.db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, candidates));
    const found = new Set(rows.map((r) => r.id));
    return candidates.find((c) => found.has(c)) ?? null;
  }

  /**
   * Applies one webhook event. Idempotent: a repeated delivery (same event id) is recorded once
   * and ignored. Events older than what a subscription already reflects are ignored too.
   */
  async handleRevenueCatEvent(
    e: RevenueCatEvent,
    raw: unknown,
  ): Promise<'applied' | 'duplicate' | 'ignored'> {
    const { db, now, logger } = this.deps;
    const at = now();
    const userId = await this.resolveUser([
      e.app_user_id,
      e.original_app_user_id,
      ...(e.aliases ?? []),
    ]);
    const inserted = await db
      .insert(webhookEvents)
      .values({
        id: `revenuecat:${e.id}`,
        source: 'revenuecat',
        type: e.type,
        userId,
        payload: raw as object,
      })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });
    if (inserted.length === 0) return 'duplicate';

    const done = (error?: string) =>
      db
        .update(webhookEvents)
        .set({ processedAt: now(), error: error ?? null })
        .where(eq(webhookEvents.id, `revenuecat:${e.id}`));

    if (e.type === 'TRANSFER') {
      // A store account moved between Voxa accounts: its subscriptions follow it.
      const to = await this.resolveUser(e.transferred_to ?? []);
      const fromIds = (e.transferred_from ?? []).filter((i) => UUID.test(i));
      if (to && fromIds.length > 0) {
        await db
          .update(subscriptions)
          .set({ userId: to })
          .where(inArray(subscriptions.userId, fromIds));
      }
      await done();
      return 'applied';
    }

    const change = changeFor(e, at);
    if (!change || !e.product_id) {
      await done();
      return 'ignored';
    }
    if (!userId) {
      logger.warn({ eventId: e.id, type: e.type }, 'RevenueCat event for an unknown user');
      await done('unknown user');
      return 'ignored';
    }

    const store = toStore(e.store);
    const plan = planFor(e.entitlement_ids, e.product_id);
    const eventAt = e.event_timestamp_ms ? new Date(e.event_timestamp_ms) : at;
    const txn = e.original_transaction_id ?? e.transaction_id ?? `rc:${userId}:${e.product_id}`;
    const applied = await this.upsertSubscription({
      userId,
      store,
      productId: e.product_id,
      plan,
      txn,
      change,
      periodType: e.period_type ?? null,
      environment: e.environment ?? 'PRODUCTION',
      eventAt,
    });
    await done();
    if (applied) {
      await this.emit({
        userId,
        type: e.type,
        plan,
        status: change.status,
        periodType: e.period_type ?? null,
        offeringId: e.presented_offering_id ?? null,
        at: eventAt,
      });
    }
    return applied ? 'applied' : 'ignored';
  }

  /** Inserts or updates one subscription; returns false when the event was older than the row. */
  private async upsertSubscription(p: {
    userId: string;
    store: Store;
    productId: string;
    plan: PaidPlan;
    txn: string;
    change: SubscriptionChange;
    periodType: string | null;
    environment: string;
    eventAt: Date;
  }): Promise<boolean> {
    const { db } = this.deps;
    return db.transaction(async (tx) => {
      let [row] = await tx
        .select()
        .from(subscriptions)
        .where(
          and(eq(subscriptions.store, p.store), eq(subscriptions.originalTransactionId, p.txn)),
        )
        .for('update');
      if (!row && !p.txn.startsWith('rc:')) {
        // Adopt a row created by a REST sync before the webhook told us the transaction id.
        [row] = await tx
          .select()
          .from(subscriptions)
          .where(
            and(
              eq(subscriptions.userId, p.userId),
              eq(subscriptions.store, p.store),
              eq(subscriptions.productId, p.productId),
              eq(subscriptions.originalTransactionId, `rc:${p.userId}:${p.productId}`),
            ),
          )
          .for('update');
      }
      const values = {
        userId: p.userId,
        store: p.store,
        productId: p.productId,
        plan: p.plan,
        status: p.change.status,
        periodType: p.periodType,
        originalTransactionId: p.txn,
        expiresAt: p.change.expiresAt,
        willRenew: p.change.willRenew,
        environment: p.environment,
        lastEventAt: p.eventAt,
      };
      if (!row) {
        await tx.insert(subscriptions).values({ id: newId(), ...values });
        return true;
      }
      if (row.lastEventAt > p.eventAt) return false;
      await tx.update(subscriptions).set(values).where(eq(subscriptions.id, row.id));
      return true;
    });
  }

  /**
   * Asks RevenueCat for the learner's current purchases (right after a purchase or a restore,
   * so access unlocks without waiting for the webhook). No-op without a secret key.
   */
  async refresh(userId: string): Promise<Entitlement> {
    const { env, now, logger } = this.deps;
    if (env.REVENUECAT_SECRET_KEY) {
      try {
        const res = await this.fetchImpl(
          `${env.REVENUECAT_API_URL}/v1/subscribers/${encodeURIComponent(userId)}`,
          {
            headers: {
              Authorization: `Bearer ${env.REVENUECAT_SECRET_KEY}`,
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(8_000),
          },
        );
        if (!res.ok) throw new Error(`RevenueCat ${res.status}`);
        const parsed = revenueCatSubscriberSchema.parse(await res.json());
        const at = now();
        for (const p of productsFromSubscriber(parsed, at)) {
          const [existing] = await this.deps.db
            .select({ txn: subscriptions.originalTransactionId })
            .from(subscriptions)
            .where(
              and(
                eq(subscriptions.userId, userId),
                eq(subscriptions.store, p.store),
                eq(subscriptions.productId, p.productId),
              ),
            )
            .orderBy(desc(subscriptions.lastEventAt))
            .limit(1);
          await this.upsertSubscription({
            userId,
            store: p.store,
            productId: p.productId,
            plan: p.plan,
            txn: existing?.txn ?? `rc:${userId}:${p.productId}`,
            change: p.change,
            periodType: p.periodType,
            environment: p.sandbox ? 'SANDBOX' : 'PRODUCTION',
            eventAt: at,
          });
        }
      } catch (err) {
        // The webhook will still arrive; the learner sees their access a little later.
        logger.warn({ err, userId }, 'RevenueCat sync failed');
      }
    }
    return this.entitlement(userId);
  }

  // ─── Grants and codes ─────────────────────────────────────────────────────

  /** Free access for `days`, added after any current grant of the same plan (grants stack). */
  async grant(
    p: {
      userId: string;
      plan: PaidPlan;
      days: number;
      reason: GrantReason;
      adminId?: string;
      sourceRef?: string;
      note?: string;
    },
    db: DbLike = this.deps.db,
  ): Promise<{ id: string; startsAt: Date; expiresAt: Date }> {
    const now = this.deps.now();
    const [latest] = await db
      .select({ expiresAt: entitlementGrants.expiresAt })
      .from(entitlementGrants)
      .where(
        and(
          eq(entitlementGrants.userId, p.userId),
          eq(entitlementGrants.plan, p.plan),
          isNull(entitlementGrants.revokedAt),
          gt(entitlementGrants.expiresAt, now),
        ),
      )
      .orderBy(desc(entitlementGrants.expiresAt))
      .limit(1);
    const startsAt = latest ? latest.expiresAt : now;
    const expiresAt = new Date(startsAt.getTime() + p.days * DAY_MS);
    const id = newId();
    await db.insert(entitlementGrants).values({
      id,
      userId: p.userId,
      plan: p.plan,
      reason: p.reason,
      startsAt,
      expiresAt,
      grantedByAdminId: p.adminId ?? null,
      sourceRef: p.sourceRef ?? null,
      note: p.note ?? null,
    });
    return { id, startsAt, expiresAt };
  }

  async revokeGrant(grantId: string): Promise<boolean> {
    const rows = await this.deps.db
      .update(entitlementGrants)
      .set({ revokedAt: this.deps.now() })
      .where(and(eq(entitlementGrants.id, grantId), isNull(entitlementGrants.revokedAt)))
      .returning({ id: entitlementGrants.id });
    return rows.length > 0;
  }

  async redeemCode(userId: string, rawCode: string): Promise<RedeemCodeResponse> {
    const code = normaliseCode(rawCode);
    const now = this.deps.now();
    const result = await this.deps.db.transaction(async (tx) => {
      const [c] = await tx.select().from(promoCodes).where(eq(promoCodes.code, code)).for('update');
      const invalid = () =>
        new AppError('NOT_FOUND', "That code isn't valid. Check it and try again.");
      if (!c || !c.active) throw invalid();
      if (c.expiresAt && c.expiresAt <= now)
        throw new AppError('CONFLICT', 'That code has expired.');
      const [already] = await tx
        .select({ id: promoRedemptions.id })
        .from(promoRedemptions)
        .where(and(eq(promoRedemptions.codeId, c.id), eq(promoRedemptions.userId, userId)));
      if (already) throw new AppError('CONFLICT', "You've already used this code.");
      if (c.maxRedemptions !== null && c.redemptionCount >= c.maxRedemptions) {
        throw new AppError('CONFLICT', 'That code has already been used up.');
      }
      // The unique index still guards against a double tap racing this check.
      const redeemed = await tx
        .insert(promoRedemptions)
        .values({ id: newId(), codeId: c.id, userId })
        .onConflictDoNothing()
        .returning({ id: promoRedemptions.id });
      if (redeemed.length === 0) throw new AppError('CONFLICT', "You've already used this code.");
      await tx
        .update(promoCodes)
        .set({ redemptionCount: sql`${promoCodes.redemptionCount} + 1` })
        .where(eq(promoCodes.id, c.id));
      await this.grant(
        { userId, plan: c.plan as PaidPlan, days: c.days, reason: 'promo', sourceRef: c.id },
        tx,
      );
      return { plan: c.plan as PaidPlan, days: c.days };
    });
    return { ...result, entitlement: await this.entitlement(userId) };
  }

  /** Subscription state used by offer eligibility. */
  async subscriptionState(userId: string): Promise<{
    state: 'never' | 'trial' | 'trial_expired' | 'active' | 'cancelled_active' | 'expired';
    lastExpiredAt: Date | null;
  }> {
    const now = this.deps.now();
    const subs = await this.deps.db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.userId, userId), ne(subscriptions.store, 'promotional')))
      .orderBy(desc(subscriptions.lastEventAt));
    if (subs.length === 0) return { state: 'never', lastExpiredAt: null };
    const live = subs.find((s) => s.status !== 'expired' && (!s.expiresAt || s.expiresAt > now));
    if (live) {
      if (live.status === 'trial')
        return { state: live.willRenew ? 'trial' : 'cancelled_active', lastExpiredAt: null };
      return { state: live.willRenew ? 'active' : 'cancelled_active', lastExpiredAt: null };
    }
    const last = subs[0]!;
    const everPaid = subs.some((s) => s.periodType !== 'TRIAL');
    return {
      state: everPaid ? 'expired' : 'trial_expired',
      lastExpiredAt: last.expiresAt ?? last.lastEventAt,
    };
  }
}

export const normaliseCode = (c: string) => c.trim().toUpperCase().replace(/\s+/g, '');

/** Compares webhook Authorization headers without leaking timing. */
export function sameSecret(given: string | undefined, expected: string): boolean {
  if (!given) return false;
  return safeEqualHex(sha256(given), sha256(expected));
}
