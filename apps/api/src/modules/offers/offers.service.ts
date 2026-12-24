import {
  isMinor,
  offerRulesSchema,
  storeMappingSchema,
  type ActiveOffer,
  type OfferRules,
  type OfferType,
  type PaidPlan,
  type StoreMapping,
  type SubscriptionState,
} from '@voxa/shared';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import { learnerProfiles, offers, userOffers, users, type OfferRow } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import type { BillingEvent, BillingService } from '../billing/billing.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';

const DAY_MS = 86_400_000;

/** Everything eligibility needs to know about one learner. */
export interface OfferContext {
  platform: 'ios' | 'android' | null;
  state: SubscriptionState;
  daysSinceExpired: number | null;
  goal: string | null;
  nativeLanguage: string | null;
  accountAgeDays: number;
  /** Redemptions of this particular offer. */
  redemptionsOfThis: number;
  /** Days since the learner last redeemed any offer, if ever. */
  daysSinceLastRedemption: number | null;
}

/**
 * Whether one offer may be shown to one learner. Pure. Returns the first failing rule, so
 * the admin preview can say why someone doesn't qualify.
 */
export function ineligibleReason(
  offer: Pick<OfferRow, 'status' | 'startsAt' | 'endsAt' | 'maxRedemptions' | 'redemptionCount'>,
  rules: OfferRules,
  c: OfferContext,
  now: Date,
): string | null {
  if (offer.status !== 'active') return 'not_active';
  if (offer.startsAt > now || offer.endsAt <= now) return 'outside_window';
  if (offer.maxRedemptions !== null && offer.redemptionCount >= offer.maxRedemptions)
    return 'sold_out';
  if (rules.platforms && (!c.platform || !rules.platforms.includes(c.platform))) return 'platform';
  if (rules.subscriptionStates && !rules.subscriptionStates.includes(c.state))
    return 'subscription_state';
  if (
    rules.minDaysSinceExpired !== undefined &&
    (c.daysSinceExpired ?? -1) < rules.minDaysSinceExpired
  )
    return 'too_soon_after_expiry';
  if (
    rules.maxDaysSinceExpired !== undefined &&
    (c.daysSinceExpired ?? Infinity) > rules.maxDaysSinceExpired
  )
    return 'too_long_after_expiry';
  if (rules.goals && (!c.goal || !rules.goals.includes(c.goal))) return 'goal';
  if (
    rules.nativeLanguages &&
    (!c.nativeLanguage || !rules.nativeLanguages.includes(c.nativeLanguage))
  )
    return 'native_language';
  if (rules.minAccountAgeDays !== undefined && c.accountAgeDays < rules.minAccountAgeDays)
    return 'account_age';
  if (c.redemptionsOfThis >= rules.maxRedemptionsPerUser) return 'already_redeemed';
  if (c.daysSinceLastRedemption !== null && c.daysSinceLastRedemption < rules.cooldownDays)
    return 'cooldown';
  return null;
}

/** Offers stored as JSON are parsed defensively: a broken one is never shown. */
export function parseOffer(o: OfferRow): { rules: OfferRules; store: StoreMapping } | null {
  const rules = offerRulesSchema.safeParse(o.rules);
  const store = storeMappingSchema.safeParse(o.storeMapping);
  return rules.success && store.success ? { rules: rules.data, store: store.data } : null;
}

export class OffersService {
  constructor(
    private readonly deps: Pick<Deps, 'db' | 'now' | 'logger'>,
    private readonly billing: Pick<BillingService, 'subscriptionState' | 'grant'>,
    private readonly notifications?: Pick<NotificationsService, 'notify'>,
  ) {}

  async context(
    userId: string,
    platform: OfferContext['platform'],
  ): Promise<Omit<OfferContext, 'redemptionsOfThis'>> {
    const { db, now } = this.deps;
    const at = now();
    const [u] = await db
      .select({
        createdAt: users.createdAt,
        goal: learnerProfiles.goal,
        nativeLanguage: learnerProfiles.nativeLanguage,
      })
      .from(users)
      .leftJoin(learnerProfiles, eq(learnerProfiles.userId, users.id))
      .where(eq(users.id, userId));
    if (!u) throw new AppError('NOT_FOUND', 'User not found');
    const sub = await this.billing.subscriptionState(userId);
    const [last] = await db
      .select({ at: userOffers.redeemedAt })
      .from(userOffers)
      .where(and(eq(userOffers.userId, userId), isNotNull(userOffers.redeemedAt)))
      .orderBy(desc(userOffers.redeemedAt))
      .limit(1);
    return {
      platform,
      state: sub.state,
      daysSinceExpired: sub.lastExpiredAt
        ? Math.floor((at.getTime() - sub.lastExpiredAt.getTime()) / DAY_MS)
        : null,
      goal: u.goal,
      nativeLanguage: u.nativeLanguage,
      accountAgeDays: Math.floor((at.getTime() - u.createdAt.getTime()) / DAY_MS),
      daysSinceLastRedemption: last?.at
        ? Math.floor((at.getTime() - last.at.getTime()) / DAY_MS)
        : null,
    };
  }

  /**
   * The single offer the app may show now (highest priority wins). Once assigned, an offer
   * keeps its honest end time for that learner; opening the app again never resets a countdown.
   */
  async active(
    userId: string,
    platform: OfferContext['platform'] = null,
  ): Promise<ActiveOffer | null> {
    const { db, now } = this.deps;
    const at = now();

    // Teen and child mode: no offers, discounts or countdowns for under-18s.
    const [age] = await db
      .select({ band: learnerProfiles.ageBand })
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, userId));
    if (isMinor(age?.band)) return null;

    const assigned = await db
      .select({ uo: userOffers, o: offers })
      .from(userOffers)
      .innerJoin(offers, eq(offers.id, userOffers.offerId))
      .where(
        and(
          eq(userOffers.userId, userId),
          inArray(userOffers.status, ['available', 'shown']),
          or(isNull(userOffers.expiresAt), gt(userOffers.expiresAt, at)),
          eq(offers.status, 'active'),
          gt(offers.endsAt, at),
        ),
      )
      .orderBy(desc(offers.priority), desc(userOffers.availableAt));
    for (const { uo, o } of assigned) {
      const parsed = parseOffer(o);
      if (!parsed) continue;
      if (parsed.rules.platforms && platform && !parsed.rules.platforms.includes(platform))
        continue;
      return this.present(uo.id, o, parsed.store, uo.expiresAt);
    }

    const candidates = await db
      .select()
      .from(offers)
      .where(and(eq(offers.status, 'active'), lte(offers.startsAt, at), gt(offers.endsAt, at)))
      .orderBy(desc(offers.priority), desc(offers.createdAt));
    if (candidates.length === 0) return null;
    const base = await this.context(userId, platform);
    const counts = await db
      .select({ offerId: userOffers.offerId, n: sql<number>`count(*)::int` })
      .from(userOffers)
      .where(and(eq(userOffers.userId, userId), eq(userOffers.status, 'redeemed')))
      .groupBy(userOffers.offerId);
    const redeemed = new Map(counts.map((c) => [c.offerId, c.n]));
    // Offers this learner already let expire are not pushed on them again.
    const lapsed = new Set(
      (
        await db
          .select({ offerId: userOffers.offerId })
          .from(userOffers)
          .where(
            and(
              eq(userOffers.userId, userId),
              inArray(userOffers.status, ['shown', 'available', 'expired']),
            ),
          )
      ).map((r) => r.offerId),
    );

    for (const o of candidates) {
      if (lapsed.has(o.id)) continue;
      const parsed = parseOffer(o);
      if (!parsed) {
        this.deps.logger.warn({ offerId: o.id }, 'offer has invalid rules; skipped');
        continue;
      }
      const reason = ineligibleReason(
        o,
        parsed.rules,
        { ...base, redemptionsOfThis: redeemed.get(o.id) ?? 0 },
        at,
      );
      if (reason) continue;
      const expiresAt = o.userValidityHours
        ? new Date(Math.min(o.endsAt.getTime(), at.getTime() + o.userValidityHours * 3_600_000))
        : o.endsAt;
      const id = newId();
      await db.insert(userOffers).values({
        id,
        userId,
        offerId: o.id,
        status: 'available',
        availableAt: at,
        expiresAt,
        platform,
      });
      return this.present(id, o, parsed.store, expiresAt);
    }
    return null;
  }

  private present(
    id: string,
    o: OfferRow,
    store: StoreMapping,
    expiresAt: Date | null,
  ): ActiveOffer {
    return {
      id,
      offerId: o.id,
      type: o.type as OfferType,
      title: o.title,
      label: o.label,
      expiresAt: expiresAt?.toISOString() ?? null,
      store,
    };
  }

  async markShown(userId: string, userOfferId: string): Promise<void> {
    const rows = await this.deps.db
      .update(userOffers)
      .set({ status: 'shown', shownAt: sql`coalesce(${userOffers.shownAt}, now())` })
      .where(
        and(
          eq(userOffers.id, userOfferId),
          eq(userOffers.userId, userId),
          inArray(userOffers.status, ['available', 'shown']),
        ),
      )
      .returning({ id: userOffers.id });
    if (rows.length === 0) throw new AppError('NOT_FOUND', 'Offer not found');
  }

  /** Free-access offers (scholarship, goodwill) are claimed in the app without a purchase. */
  async claimGrant(userId: string, userOfferId: string) {
    const { db, now } = this.deps;
    const at = now();
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ uo: userOffers, o: offers })
        .from(userOffers)
        .innerJoin(offers, eq(offers.id, userOffers.offerId))
        .where(and(eq(userOffers.id, userOfferId), eq(userOffers.userId, userId)))
        .for('update');
      if (!row) throw new AppError('NOT_FOUND', 'Offer not found');
      const store = parseOffer(row.o)?.store;
      if (!store?.grantPlan || store.grantPlan === 'free' || !store.grantDays) {
        throw new AppError('CONFLICT', 'This offer is redeemed through the store');
      }
      if (
        !['available', 'shown'].includes(row.uo.status) ||
        (row.uo.expiresAt && row.uo.expiresAt <= at)
      ) {
        throw new AppError('CONFLICT', 'This offer has ended');
      }
      await tx
        .update(userOffers)
        .set({ status: 'redeemed', redeemedAt: at })
        .where(eq(userOffers.id, userOfferId));
      await tx
        .update(offers)
        .set({ redemptionCount: sql`${offers.redemptionCount} + 1` })
        .where(eq(offers.id, row.o.id));
      const grant = await this.billing.grant(
        {
          userId,
          plan: store.grantPlan as PaidPlan,
          days: store.grantDays,
          reason: 'offer',
          sourceRef: row.o.id,
        },
        tx,
      );
      return {
        plan: store.grantPlan as PaidPlan,
        days: store.grantDays,
        expiresAt: grant.expiresAt.toISOString(),
      };
    });
  }

  /**
   * Store purchases: a purchase from the paywall the offer opened marks it redeemed. When a
   * subscription ends, a win-back offer the learner now qualifies for is announced (marketing
   * consent and caps still apply in the gatekeeper).
   */
  async onBillingEvent(e: BillingEvent): Promise<void> {
    const { db, now } = this.deps;
    const at = now();
    const purchase = ['INITIAL_PURCHASE', 'NON_RENEWING_PURCHASE', 'PRODUCT_CHANGE'].includes(
      e.type,
    );
    if (purchase && e.offeringId) {
      const open = await db
        .select({ uo: userOffers, o: offers })
        .from(userOffers)
        .innerJoin(offers, eq(offers.id, userOffers.offerId))
        .where(
          and(eq(userOffers.userId, e.userId), inArray(userOffers.status, ['available', 'shown'])),
        );
      const match = open.find(({ o }) => parseOffer(o)?.store.offeringId === e.offeringId);
      if (match) {
        await db
          .update(userOffers)
          .set({ status: 'redeemed', redeemedAt: at })
          .where(eq(userOffers.id, match.uo.id));
        await db
          .update(offers)
          .set({ redemptionCount: sql`${offers.redemptionCount} + 1` })
          .where(eq(offers.id, match.o.id));
      }
    }
    if (e.type === 'EXPIRATION' && this.notifications) {
      const offer = await this.active(e.userId);
      if (offer) {
        await this.notifications.notify(e.userId, {
          templateKey: 'offer_available',
          vars: { title: offer.title, label: offer.label },
          dedupeKey: `offer:${offer.id}`,
          deferrable: true,
        });
      }
    }
  }
}
