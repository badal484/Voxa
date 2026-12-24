import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { promoCodes, subscriptions, users } from '../src/db/schema.js';
import { newId } from '../src/lib/ids.js';
import { BillingService, bestAccess } from '../src/modules/billing/billing.service.js';
import { changeFor } from '../src/modules/billing/revenuecat.js';
import { createTestContext, onboardedUser, signIn, type TestContext } from './helpers.js';

const INTERNAL = { Authorization: 'Bearer test-internal-key-that-is-long-enough-123456' };
const WEBHOOK = { Authorization: 'Bearer test-revenuecat-webhook-secret' };
const DAY = 86_400_000;

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(async () => ctx.reset());
afterAll(async () => ctx.close());

async function userId(email = 'priya@example.com') {
  const [u] = await ctx.deps.db.select({ id: users.id, email: users.email }).from(users);
  if (!u || u.email !== email) throw new Error('no user');
  return u.id;
}

let seq = 0;
function rcEvent(uid: string, over: Record<string, unknown> = {}) {
  const now = ctx.clock.now.getTime();
  return {
    api_version: '1.0',
    event: {
      id: `evt_${++seq}`,
      type: 'INITIAL_PURCHASE',
      app_user_id: uid,
      original_app_user_id: uid,
      aliases: [uid],
      product_id: 'voxa_pro_annual',
      entitlement_ids: ['pro'],
      period_type: 'TRIAL',
      purchased_at_ms: now,
      expiration_at_ms: now + 7 * DAY,
      event_timestamp_ms: now,
      store: 'APP_STORE',
      environment: 'SANDBOX',
      original_transaction_id: 'txn_1',
      transaction_id: 'txn_1',
      ...over,
    },
  };
}

const send = (body: object, auth = WEBHOOK) =>
  request(ctx.app).post('/webhooks/revenuecat').set(auth).send(body);
const billing = (auth: Record<string, string>) =>
  request(ctx.app).get('/v1/billing').set(auth).expect(200);

async function talk(auth: Record<string, string>, seconds: number) {
  const { sessionId } = (
    await request(ctx.app)
      .post('/v1/conversations')
      .set(auth)
      .send({ scenarioId: 'first_chat' })
      .expect(201)
  ).body;
  await request(ctx.app)
    .post(`/internal/v1/sessions/${sessionId}/complete`)
    .set(INTERNAL)
    .send({
      endedReason: 'learner_left',
      transcript: [
        { role: 'coach', text: 'Hello! How are you today?', atMs: 0 },
        { role: 'learner', text: 'I am fine, thank you, and I want to practise.', atMs: 2000 },
      ],
      startedAt: new Date(ctx.clock.now.getTime() - seconds * 1000).toISOString(),
      endedAt: ctx.clock.now.toISOString(),
    })
    .expect(200);
}

describe('plans and the daily allowance', () => {
  it('starts on the free plan with 5 minutes a day', async () => {
    const auth = await onboardedUser(ctx);
    expect((await billing(auth)).body).toMatchObject({
      plan: 'free',
      status: 'none',
      usage: { talkMinutesToday: 0, dailyTalkMinutes: 5, remainingMinutes: 5 },
    });
  });

  it('shortens the next call to what is left, then shows the paywall; tests stay free', async () => {
    const auth = await onboardedUser(ctx);
    await talk(auth, 150);
    const next = await request(ctx.app)
      .post('/v1/conversations')
      .set(auth)
      .send({ scenarioId: 'first_chat' })
      .expect(201);
    expect(next.body.maxMinutes).toBe(2);
    const agent = await request(ctx.app)
      .get(`/internal/v1/sessions/${next.body.sessionId}/context`)
      .set(INTERNAL)
      .expect(200);
    expect(agent.body.maxMinutes).toBe(2);

    await talk(auth, 150); // 5 minutes used
    const blocked = await request(ctx.app)
      .post('/v1/conversations')
      .set(auth)
      .send({ scenarioId: 'first_chat' })
      .expect(402);
    expect(blocked.body.error.code).toBe('PLAN_LIMIT_REACHED');
    await request(ctx.app)
      .post('/v1/assessments')
      .set(auth)
      .send({ kind: 'placement', selfRating: 3 })
      .expect(201);

    // A new day in the learner's time zone brings a new allowance.
    ctx.clock.advance(DAY);
    const { accessToken } = await signIn(ctx);
    expect(
      (await billing({ Authorization: `Bearer ${accessToken}` })).body.usage.remainingMinutes,
    ).toBe(5);
  });
});

describe('RevenueCat webhook', () => {
  it('rejects wrong credentials', async () => {
    await onboardedUser(ctx);
    const uid = await userId();
    await send(rcEvent(uid), { Authorization: 'Bearer nope' }).expect(401);
  });

  it('unlocks Pro for a trial, ignores repeats, and follows cancellation and refund', async () => {
    const auth = await onboardedUser(ctx);
    const uid = await userId();
    const purchase = rcEvent(uid);
    expect((await send(purchase).expect(200)).body.outcome).toBe('applied');
    expect((await send(purchase).expect(200)).body.outcome).toBe('duplicate');
    expect((await billing(auth)).body).toMatchObject({
      plan: 'pro',
      status: 'trial',
      store: 'app_store',
      willRenew: true,
      usage: { dailyTalkMinutes: 30 },
    });

    ctx.clock.advance(1000);
    await send(rcEvent(uid, { type: 'CANCELLATION', event_timestamp_ms: ctx.clock.now.getTime() }));
    expect((await billing(auth)).body).toMatchObject({
      plan: 'pro',
      status: 'cancelled_active',
      willRenew: false,
    });

    // A late, older event does not undo the cancellation.
    expect(
      (
        await send(
          rcEvent(uid, { type: 'RENEWAL', event_timestamp_ms: ctx.clock.now.getTime() - 5000 }),
        )
      ).body.outcome,
    ).toBe('ignored');

    // Refund: RevenueCat sends a cancellation whose expiry is now; access ends at once.
    ctx.clock.advance(1000);
    await send(
      rcEvent(uid, {
        type: 'CANCELLATION',
        cancel_reason: 'CUSTOMER_SUPPORT',
        expiration_at_ms: ctx.clock.now.getTime(),
        event_timestamp_ms: ctx.clock.now.getTime(),
      }),
    );
    expect((await billing(auth)).body.plan).toBe('free');
  });

  it('records events for unknown users without failing, and moves subscriptions on transfer', async () => {
    const auth = await onboardedUser(ctx);
    const uid = await userId();
    expect((await send(rcEvent('$RCAnonymousID:abc')).expect(200)).body.outcome).toBe('ignored');

    const otherAuth = await onboardedUser(ctx, 'arjun@example.com');
    await send(rcEvent(uid, { period_type: 'NORMAL' }));
    const [other] = (
      await ctx.deps.db.select({ id: users.id, email: users.email }).from(users)
    ).filter((u) => u.email === 'arjun@example.com');
    await send({
      event: {
        id: `evt_${++seq}`,
        type: 'TRANSFER',
        transferred_from: [uid],
        transferred_to: [other!.id],
      },
    });
    expect((await billing(auth)).body.plan).toBe('free');
    expect((await billing(otherAuth)).body).toMatchObject({ plan: 'pro', status: 'active' });
  });

  it('picks the highest plan and keeps billing-issue grace access', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    const later = new Date(now.getTime() + DAY);
    expect(
      bestAccess(
        [
          { plan: 'pro', status: 'active', store: 'app_store', expiresAt: later, willRenew: true },
          {
            plan: 'premium',
            status: 'expired',
            store: 'app_store',
            expiresAt: later,
            willRenew: false,
          },
        ],
        [{ plan: 'premium', expiresAt: later }],
        now,
      ),
    ).toMatchObject({ plan: 'premium', status: 'granted' });
    expect(
      changeFor(
        {
          id: 'e',
          type: 'BILLING_ISSUE',
          expiration_at_ms: now.getTime() - 1000,
          grace_period_expiration_at_ms: later.getTime(),
        },
        now,
      ),
    ).toEqual({ status: 'billing_issue', willRenew: true, expiresAt: later });
  });
});

describe('sync and codes', () => {
  it('confirms a purchase from the RevenueCat API without waiting for the webhook', async () => {
    const auth = await onboardedUser(ctx);
    const uid = await userId();
    const expires = new Date(ctx.clock.now.getTime() + 30 * DAY).toISOString();
    const service = new BillingService(
      { ...ctx.deps, env: { ...ctx.deps.env, REVENUECAT_SECRET_KEY: 'sk_test_123456' } },
      (async (url: string) => {
        expect(url).toContain(`/v1/subscribers/${uid}`);
        return new Response(
          JSON.stringify({
            subscriber: {
              entitlements: {
                premium: { expires_date: expires, product_identifier: 'voxa_premium_annual' },
              },
              subscriptions: {
                voxa_premium_annual: {
                  expires_date: expires,
                  period_type: 'normal',
                  store: 'play_store',
                },
              },
            },
          }),
        );
      }) as typeof fetch,
    );
    expect(await service.refresh(uid)).toMatchObject({
      plan: 'premium',
      status: 'active',
      store: 'play_store',
    });

    // The webhook then adopts the same row instead of adding a second one.
    await send(
      rcEvent(uid, {
        product_id: 'voxa_premium_annual',
        entitlement_ids: ['premium'],
        store: 'PLAY_STORE',
        period_type: 'NORMAL',
        original_transaction_id: 'GPA.1234',
        expiration_at_ms: Date.parse(expires),
        event_timestamp_ms: ctx.clock.now.getTime() + 1000,
      }),
    );
    const rows = await ctx.deps.db.select().from(subscriptions);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.originalTransactionId).toBe('GPA.1234');
    expect((await billing(auth)).body.plan).toBe('premium');
  });

  it('redeems a code once per learner, within its limits, and stacks grants', async () => {
    const auth = await onboardedUser(ctx);
    await ctx.deps.db.insert(promoCodes).values([
      { id: newId(), code: 'TEACHER25', plan: 'pro', days: 30, maxRedemptions: 1 },
      { id: newId(), code: 'SCHOLAR', plan: 'pro', days: 10 },
    ]);
    const res = await request(ctx.app)
      .post('/v1/billing/redeem')
      .set(auth)
      .send({ code: ' teacher25 ' })
      .expect(200);
    expect(res.body).toMatchObject({
      plan: 'pro',
      days: 30,
      entitlement: { plan: 'pro', status: 'granted' },
    });
    const first = Date.parse(res.body.entitlement.expiresAt);

    const again = await request(ctx.app)
      .post('/v1/billing/redeem')
      .set(auth)
      .send({ code: 'TEACHER25' })
      .expect(409);
    expect(again.body.error.message).toMatch(/already used/);
    const other = await onboardedUser(ctx, 'arjun@example.com');
    await request(ctx.app)
      .post('/v1/billing/redeem')
      .set(other)
      .send({ code: 'TEACHER25' })
      .expect(409);
    await request(ctx.app)
      .post('/v1/billing/redeem')
      .set(auth)
      .send({ code: 'NOPE00' })
      .expect(404);

    const stacked = await request(ctx.app)
      .post('/v1/billing/redeem')
      .set(auth)
      .send({ code: 'SCHOLAR' })
      .expect(200);
    expect(Date.parse(stacked.body.entitlement.expiresAt) - first).toBe(10 * DAY);
  });
});
