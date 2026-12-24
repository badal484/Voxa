import { offerRulesSchema } from '@voxa/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { offers, users } from '../src/db/schema.js';
import { newId } from '../src/lib/ids.js';
import { BillingService } from '../src/modules/billing/billing.service.js';
import {
  ineligibleReason,
  OffersService,
  type OfferContext,
} from '../src/modules/offers/offers.service.js';
import { JourneyRunner } from '../src/modules/notifications/journeys.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { createTestContext, onboardedUser, signIn, type TestContext } from './helpers.js';

const DAY = 86_400_000;
const WEBHOOK = { Authorization: 'Bearer test-revenuecat-webhook-secret' };

describe('offer eligibility', () => {
  const now = new Date('2026-06-10T12:00:00Z');
  const offer = {
    status: 'active',
    startsAt: new Date(now.getTime() - DAY),
    endsAt: new Date(now.getTime() + DAY),
    maxRedemptions: null,
    redemptionCount: 0,
  };
  const ctx: OfferContext = {
    platform: 'ios',
    state: 'expired',
    daysSinceExpired: 10,
    goal: 'job_interview',
    nativeLanguage: 'hi',
    accountAgeDays: 60,
    redemptionsOfThis: 0,
    daysSinceLastRedemption: null,
  };
  const rules = (r: object) => offerRulesSchema.parse(r);

  it('explains why a learner does not qualify', () => {
    const winBack = rules({
      subscriptionStates: ['expired'],
      minDaysSinceExpired: 7,
      maxDaysSinceExpired: 30,
    });
    expect(ineligibleReason(offer, winBack, ctx, now)).toBeNull();
    expect(ineligibleReason(offer, winBack, { ...ctx, daysSinceExpired: 3 }, now)).toBe(
      'too_soon_after_expiry',
    );
    expect(ineligibleReason(offer, winBack, { ...ctx, state: 'active' }, now)).toBe(
      'subscription_state',
    );
    expect(ineligibleReason({ ...offer, status: 'paused' }, winBack, ctx, now)).toBe('not_active');
    expect(
      ineligibleReason({ ...offer, maxRedemptions: 5, redemptionCount: 5 }, winBack, ctx, now),
    ).toBe('sold_out');
    expect(ineligibleReason(offer, rules({ platforms: ['android'] }), ctx, now)).toBe('platform');
    expect(ineligibleReason(offer, rules({ goals: ['travel'] }), ctx, now)).toBe('goal');
    expect(ineligibleReason(offer, rules({}), { ...ctx, redemptionsOfThis: 1 }, now)).toBe(
      'already_redeemed',
    );
    expect(ineligibleReason(offer, rules({}), { ...ctx, daysSinceLastRedemption: 30 }, now)).toBe(
      'cooldown',
    );
  });
});

describe('offers API', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext();
  });
  beforeEach(async () => t.reset());
  afterAll(async () => t.close());

  const addOffer = (over: Partial<typeof offers.$inferInsert> = {}) =>
    t.deps.db.insert(offers).values({
      id: newId(),
      key: `offer_${Math.random().toString(36).slice(2, 8)}`,
      type: 'onboarding',
      title: 'Start strong',
      label: '40% off your first year',
      storeMapping: { offeringId: 'onboarding_40' },
      rules: { subscriptionStates: ['never'] },
      discountPercent: 40,
      startsAt: new Date(t.clock.now.getTime() - DAY),
      endsAt: new Date(t.clock.now.getTime() + 30 * DAY),
      userValidityHours: 48,
      status: 'active',
      createdByAdminId: newId(),
      ...over,
    });
  const fresh = async () => ({ Authorization: `Bearer ${(await signIn(t)).accessToken}` });
  const active = (auth: Record<string, string>) =>
    request(t.app).get('/v1/offers/active?platform=ios').set(auth).expect(200);

  it('announces an offer held back by quiet hours the next morning, once', async () => {
    // 23:30 UTC: inside the learner's quiet hours (22:00-08:00, UTC learner).
    t.clock.now = new Date('2026-06-10T23:30:00Z');
    let auth = await onboardedUser(t);
    await request(t.app)
      .put('/v1/notifications/preferences')
      .set(auth)
      .send({ marketingConsent: true })
      .expect(200);
    await addOffer({ title: 'Start strong' });
    // An offer handed out at night (as a lapsed subscription does) is deferred, not stored.
    const [user] = await t.deps.db.select({ id: users.id }).from(users);
    const notifications = new NotificationsService(t.deps, t.deps.push);
    const service = new OffersService(t.deps, new BillingService(t.deps), notifications);
    const offer = await service.active(user!.id);
    expect(offer).toMatchObject({ title: 'Start strong' });
    expect(
      await notifications.notify(user!.id, {
        templateKey: 'offer_available',
        vars: { title: offer!.title, label: offer!.label },
        dedupeKey: `offer:${offer!.id}`,
        deferrable: true,
      }),
    ).toMatchObject({ status: 'deferred' });

    const runner = new JourneyRunner(t.deps, notifications);
    const offerNotices = async () =>
      (await request(t.app).get('/v1/notifications/inbox').set(auth)).body.items.filter(
        (n: { deepLink: string }) => n.deepLink === 'voxa://offer',
      );
    await runner.run();
    expect(await offerNotices()).toEqual([]);

    t.clock.now = new Date('2026-06-11T09:00:00Z');
    auth = await fresh(); // the clock jumped past the access token's lifetime
    await runner.run();
    await runner.run();
    expect(await offerNotices()).toEqual([
      expect.objectContaining({ title: 'Start strong', body: '40% off your first year' }),
    ]);
  });

  it('never shows offers to under-18s', async () => {
    const auth = await onboardedUser(t);
    await addOffer({ key: 'high', priority: 5, title: 'High' });
    expect((await active(auth)).body.offer).toMatchObject({ title: 'High' });
    for (const ageBand of ['13_17', 'under_13']) {
      await request(t.app).patch('/v1/me/profile').set(auth).send({ ageBand }).expect(200);
      expect((await active(auth)).body.offer).toBeNull();
    }
  });

  it('shows the highest-priority offer with a countdown that does not reset', async () => {
    const auth = await onboardedUser(t);
    await addOffer({ key: 'low', priority: 1, title: 'Low' });
    await addOffer({ key: 'high', priority: 5, title: 'High' });
    await addOffer({ key: 'paused', priority: 9, status: 'paused' });
    const first = (await active(auth)).body.offer;
    expect(first).toMatchObject({
      title: 'High',
      type: 'onboarding',
      store: { offeringId: 'onboarding_40' },
    });
    expect(Date.parse(first.expiresAt) - t.clock.now.getTime()).toBe(48 * 3_600_000);

    await request(t.app).post(`/v1/offers/${first.id}/shown`).set(auth).expect(204);
    t.clock.advance(3_600_000);
    expect((await active(await fresh())).body.offer).toMatchObject({
      id: first.id,
      expiresAt: first.expiresAt,
    });

    // After it ends, it is not offered again; the next one in line is.
    t.clock.advance(48 * 3_600_000);
    expect((await active(await fresh())).body.offer).toMatchObject({ title: 'Low' });
  });

  it('marks an offer redeemed when the purchase came from its paywall', async () => {
    const auth = await onboardedUser(t);
    await addOffer();
    const offer = (await active(auth)).body.offer;
    const [u] = await t.deps.db.select({ id: users.id }).from(users);
    const now = t.clock.now.getTime();
    await request(t.app)
      .post('/webhooks/revenuecat')
      .set(WEBHOOK)
      .send({
        event: {
          id: 'evt_offer',
          type: 'INITIAL_PURCHASE',
          app_user_id: u!.id,
          product_id: 'voxa_pro_annual',
          entitlement_ids: ['pro'],
          period_type: 'NORMAL',
          presented_offering_id: 'onboarding_40',
          expiration_at_ms: now + 365 * DAY,
          event_timestamp_ms: now,
          store: 'APP_STORE',
          original_transaction_id: 'txn_offer',
        },
      })
      .expect(200);
    expect((await active(auth)).body.offer).toBeNull();
    const [row] = await t.deps.db.select().from(offers);
    expect(row?.redemptionCount).toBe(1);
    expect(offer.id).toBeTruthy();
  });

  it('claims a free-access offer once', async () => {
    const auth = await onboardedUser(t);
    await addOffer({ type: 'grant', storeMapping: { grantPlan: 'pro', grantDays: 14 }, rules: {} });
    const offer = (await active(auth)).body.offer;
    const claim = await request(t.app).post(`/v1/offers/${offer.id}/claim`).set(auth).expect(200);
    expect(claim.body).toMatchObject({ plan: 'pro', days: 14 });
    expect((await request(t.app).get('/v1/billing').set(auth)).body).toMatchObject({
      plan: 'pro',
      status: 'granted',
    });
    await request(t.app).post(`/v1/offers/${offer.id}/claim`).set(auth).expect(409);
  });
});
