import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { adminAuditLog, adminUsers, users } from '../src/db/schema.js';
import { newId } from '../src/lib/ids.js';
import { base32Decode, hotp, timeStep, verifyTotp } from '../src/modules/admin/totp.js';
import { createTestContext, lastCode, onboardedUser, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(async () => {
  await ctx.reset();
});
afterAll(async () => ctx.close());

const api = () => request(ctx.app);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const secrets = new Map<string, string>();

async function addAdmin(email: string, role = 'super_admin', name = 'Ana Admin') {
  const id = newId();
  await ctx.deps.db.insert(adminUsers).values({ id, email, name, role });
  return id;
}

/** Full admin sign-in: emailed code, then the authenticator (enrolled on first sign-in). */
async function adminSignIn(email: string): Promise<Record<string, string>> {
  await api().post('/admin/v1/auth/request-code').send({ email }).expect(202);
  const verified = await api()
    .post('/admin/v1/auth/verify-code')
    .send({ email, code: lastCode(ctx) })
    .expect(200);
  const pending = bearer(verified.body.token);
  if (verified.body.next === 'enrol_totp') {
    const enrol = await api().post('/admin/v1/auth/totp/enrol').set(pending).expect(200);
    secrets.set(email, enrol.body.secret);
  }
  const code = hotp(base32Decode(secrets.get(email)!), timeStep(ctx.clock.now));
  await api().post('/admin/v1/auth/totp/verify').set(pending).send({ code }).expect(200);
  return pending;
}

describe('TOTP', () => {
  it('matches the RFC 6238 test vector and allows one step of drift', () => {
    // RFC 6238 appendix B: ASCII "12345678901234567890", T = 59s → 94287082 (8 digits) → 287082.
    const secret = Buffer.from('12345678901234567890');
    expect(hotp(secret, 1)).toBe('287082');
    const b32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    expect(verifyTotp(b32, '287082', new Date(59_000))).toBe(1);
    expect(verifyTotp(b32, '287082', new Date(89_000))).toBe(1);
    expect(verifyTotp(b32, '287082', new Date(150_000))).toBeNull();
  });
});

describe('admin sign-in', () => {
  it('needs the emailed code and the authenticator; learner tokens never work', async () => {
    await addAdmin('ana@voxa.test');
    // Unknown addresses get the same answer and no email.
    await api().post('/admin/v1/auth/request-code').send({ email: 'nobody@voxa.test' }).expect(202);
    expect(ctx.emails).toHaveLength(0);

    await api().post('/admin/v1/auth/request-code').send({ email: 'ana@voxa.test' }).expect(202);
    const verified = await api()
      .post('/admin/v1/auth/verify-code')
      .send({ email: 'ana@voxa.test', code: lastCode(ctx) })
      .expect(200);
    expect(verified.body.next).toBe('enrol_totp');
    const pending = bearer(verified.body.token);
    const half = await api().get('/admin/v1/auth/me').set(pending).expect(401);
    expect(half.body.error.code).toBe('TOTP_REQUIRED');

    const { secret, otpauthUri } = (
      await api().post('/admin/v1/auth/totp/enrol').set(pending).expect(200)
    ).body;
    expect(otpauthUri).toContain('otpauth://totp/');
    const [stored] = await ctx.deps.db.select().from(adminUsers);
    expect(stored?.totpSecret).not.toContain(secret); // encrypted at rest

    const bad = await api()
      .post('/admin/v1/auth/totp/verify')
      .set(pending)
      .send({ code: '000000' })
      .expect(400);
    expect(bad.body.error.code).toBe('TOTP_INVALID');
    const code = hotp(base32Decode(secret), timeStep(ctx.clock.now));
    await api().post('/admin/v1/auth/totp/verify').set(pending).send({ code }).expect(200);
    expect((await api().get('/admin/v1/auth/me').set(pending).expect(200)).body).toMatchObject({
      email: 'ana@voxa.test',
      role: 'super_admin',
    });

    // The same authenticator code can't be used twice.
    await api().post('/admin/v1/auth/request-code').send({ email: 'ana@voxa.test' }).expect(202);
    const again = await api()
      .post('/admin/v1/auth/verify-code')
      .send({ email: 'ana@voxa.test', code: lastCode(ctx) })
      .expect(200);
    expect(again.body.next).toBe('verify_totp');
    await api()
      .post('/admin/v1/auth/totp/verify')
      .set(bearer(again.body.token))
      .send({ code })
      .expect(400);

    const learner = await onboardedUser(ctx);
    await api().get('/admin/v1/dashboard').set(learner).expect(401);
  });

  it('ends idle sessions and logs out', async () => {
    await addAdmin('ana@voxa.test');
    const auth = await adminSignIn('ana@voxa.test');
    ctx.clock.advance(29 * 60_000);
    await api().get('/admin/v1/dashboard').set(auth).expect(200);
    ctx.clock.advance(31 * 60_000);
    await api().get('/admin/v1/dashboard').set(auth).expect(401);

    ctx.clock.advance(60_000);
    const next = await adminSignIn('ana@voxa.test');
    await api().post('/admin/v1/auth/logout').set(next).expect(204);
    await api().get('/admin/v1/auth/me').set(next).expect(401);
  });
});

describe('permissions, users and audit', () => {
  it('limits each role to its permissions', async () => {
    await addAdmin('sam@voxa.test', 'support', 'Sam Support');
    await addAdmin('ali@voxa.test', 'analyst', 'Ali Analyst');
    const support = await adminSignIn('sam@voxa.test');
    const analyst = await adminSignIn('ali@voxa.test');
    await onboardedUser(ctx);
    const [u] = await ctx.deps.db.select({ id: users.id }).from(users);

    await api().get('/admin/v1/users').set(support).expect(200);
    const denied = await api()
      .post(`/admin/v1/users/${u!.id}/reveal`)
      .set(support)
      .send({ reason: 'checking identity' })
      .expect(403);
    expect(denied.body.error.message).toMatch(/users\.pii\.read/);
    await api()
      .post(`/admin/v1/users/${u!.id}/grants`)
      .set(analyst)
      .send({ plan: 'pro', days: 7, reason: 'goodwill' })
      .expect(403);
    await api().get('/admin/v1/admins').set(support).expect(403);
    await api().get('/admin/v1/audit-log').set(analyst).expect(403);
  });

  it('masks personal data, logs reveals and grants, and keeps the log append-only', async () => {
    await addAdmin('ana@voxa.test');
    const auth = await adminSignIn('ana@voxa.test');
    await onboardedUser(ctx);
    const [u] = await ctx.deps.db.select({ id: users.id }).from(users);

    const list = await api().get('/admin/v1/users?q=priya').set(auth).expect(200);
    expect(list.body.items[0]).toMatchObject({
      id: u!.id,
      email: 'pr***@example.com',
      displayName: 'Priya',
    });
    await api().post(`/admin/v1/users/${u!.id}/reveal`).set(auth).send({ reason: 'x' }).expect(422);
    const reveal = await api()
      .post(`/admin/v1/users/${u!.id}/reveal`)
      .set(auth)
      .send({ reason: 'Learner asked support about a refund' })
      .expect(200);
    expect(reveal.body.email).toBe('priya@example.com');

    const grant = await api()
      .post(`/admin/v1/users/${u!.id}/grants`)
      .set(auth)
      .send({ plan: 'pro', days: 7, reason: 'Sorry for the outage' })
      .expect(201);
    expect(grant.body.entitlement).toMatchObject({ plan: 'pro', status: 'granted' });
    const detail = await api().get(`/admin/v1/users/${u!.id}`).set(auth).expect(200);
    expect(detail.body).toMatchObject({
      email: 'pr***@example.com',
      entitlement: { plan: 'pro' },
      grants: [{ reason: 'support' }],
    });

    const log = await api().get('/admin/v1/audit-log?targetType=user').set(auth).expect(200);
    expect(log.body.items.map((e: { action: string }) => e.action)).toEqual([
      'user.grant',
      'user.pii_reveal',
    ]);
    const cause = (p: PromiseLike<unknown>) =>
      Promise.resolve(p).then(
        () => 'ok',
        (e: { cause?: Error }) => e.cause?.message ?? '',
      );
    expect(await cause(ctx.deps.db.update(adminAuditLog).set({ reason: 'edited' }))).toMatch(
      /append-only/,
    );
    expect(await cause(ctx.deps.db.delete(adminAuditLog))).toMatch(/append-only/);
  });
});

describe('offers and codes', () => {
  const body = (over: object = {}) => ({
    key: 'win_back_60',
    type: 'win_back',
    title: 'Come back to Voxa',
    label: '60% off your first year back',
    storeMapping: { offeringId: 'win_back_60' },
    rules: { subscriptionStates: ['expired'], minDaysSinceExpired: 7 },
    discountPercent: 60,
    startsAt: new Date(Date.now() - 86_400_000).toISOString(),
    endsAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    ...over,
  });

  it('needs a second person for discounts over 50%', async () => {
    await addAdmin('ana@voxa.test');
    await addAdmin('ben@voxa.test', 'ops', 'Ben Ops');
    const ana = await adminSignIn('ana@voxa.test');
    const ben = await adminSignIn('ben@voxa.test');
    const created = await api().post('/admin/v1/offers').set(ana).send(body()).expect(201);
    await api().post('/admin/v1/offers').set(ana).send(body()).expect(409);
    const submitted = await api()
      .post(`/admin/v1/offers/${created.body.id}/submit`)
      .set(ana)
      .expect(200);
    expect(submitted.body.status).toBe('pending_approval');
    await api().post(`/admin/v1/offers/${created.body.id}/approve`).set(ana).expect(403);
    const approved = await api()
      .post(`/admin/v1/offers/${created.body.id}/approve`)
      .set(ben)
      .expect(200);
    expect(approved.body).toMatchObject({ status: 'active' });

    const small = await api()
      .post('/admin/v1/offers')
      .set(ana)
      .send(body({ key: 'save_20', discountPercent: 20 }))
      .expect(201);
    expect(
      (await api().post(`/admin/v1/offers/${small.body.id}/submit`).set(ana)).body.status,
    ).toBe('active');
  });

  it('creates partner codes that learners can redeem once', async () => {
    await addAdmin('ana@voxa.test');
    const auth = await adminSignIn('ana@voxa.test');
    const batch = await api()
      .post('/admin/v1/promo-codes')
      .set(auth)
      .send({ count: 3, prefix: 'UNI', plan: 'pro', days: 30, partner: 'City University' })
      .expect(201);
    expect(batch.body.codes).toHaveLength(3);
    expect(batch.body.codes[0]).toMatch(/^UNI[A-Z2-9]{8}$/);
    const learner = await onboardedUser(ctx);
    await api()
      .post('/v1/billing/redeem')
      .set(learner)
      .send({ code: batch.body.codes[0] })
      .expect(200);
    const other = await onboardedUser(ctx, 'arjun@example.com');
    await api()
      .post('/v1/billing/redeem')
      .set(other)
      .send({ code: batch.body.codes[0] })
      .expect(409);
  });
});

describe('campaigns', () => {
  const body = {
    name: 'Meeting practice launch',
    category: 'product',
    segment: { goals: ['job_interview'] },
    title: 'New for you, {{name}}',
    body: 'Practise job interviews with a realistic panel.',
    deepLink: 'voxa://today',
  };

  it('checks variables, requires a test, sends to consenting learners, and stops on demand', async () => {
    await addAdmin('priya@example.com', 'marketing', 'Priya Marketing');
    const auth = await adminSignIn('priya@example.com');
    const bad = await api()
      .post('/admin/v1/campaigns')
      .set(auth)
      .send({ ...body, title: 'Hi {{first_name}}' })
      .expect(422);
    expect(bad.body.error.message).toMatch(/first_name/);

    const self = await onboardedUser(ctx); // the admin's own learner account
    const other = await onboardedUser(ctx, 'arjun@example.com');
    await api()
      .put('/v1/notifications/preferences')
      .set(other)
      .send({ marketingConsent: true })
      .expect(200);

    const c = (await api().post('/admin/v1/campaigns').set(auth).send(body).expect(201)).body;
    expect(
      (await api().get(`/admin/v1/campaigns/${c.id}/preview`).set(auth)).body.audienceSize,
    ).toBe(2);
    await api().post(`/admin/v1/campaigns/${c.id}/submit`).set(auth).expect(409);
    await api().post(`/admin/v1/campaigns/${c.id}/test-send`).set(auth).send({}).expect(200);
    const inbox = await api().get('/v1/notifications/inbox').set(self).expect(200);
    expect(inbox.body.items[0].title).toBe('[Test] New for you, Alex');

    expect(
      (await api().post(`/admin/v1/campaigns/${c.id}/submit`).set(auth).expect(200)).body.status,
    ).toBe('approved');
    await api().post(`/admin/v1/campaigns/${c.id}/send`).set(auth).expect(200);
    expect(ctx.campaignJobs).toEqual([c.id]);

    const runner = (await import('../src/modules/admin/campaigns.service.js')).CampaignsService;
    const { NotificationsService } =
      await import('../src/modules/notifications/notifications.service.js');
    const service = new runner(
      ctx.deps,
      { audit: async () => undefined },
      new NotificationsService(ctx.deps, ctx.deps.push),
    );
    expect(await service.run(c.id)).toEqual({ status: 'done', processed: 2 });
    expect(await service.run(c.id)).toEqual({ status: 'done', processed: 0 });
    const stats = (await api().get(`/admin/v1/campaigns/${c.id}/stats`).set(auth).expect(200)).body;
    expect(stats).toMatchObject({ status: 'done', sent: 1, suppressed: 1 });
    const otherInbox = await api().get('/v1/notifications/inbox').set(other).expect(200);
    expect(otherInbox.body.items[0].title).toBe('New for you, Priya');

    const c2 = (
      await api()
        .post('/admin/v1/campaigns')
        .set(auth)
        .send({ ...body, name: 'Second one' })
    ).body;
    await api().post(`/admin/v1/campaigns/${c2.id}/test-send`).set(auth).send({}).expect(200);
    await api().post(`/admin/v1/campaigns/${c2.id}/submit`).set(auth).expect(200);
    await api().post(`/admin/v1/campaigns/${c2.id}/send`).set(auth).expect(200);
    const stop = await api()
      .post('/admin/v1/campaigns/emergency-stop')
      .set(auth)
      .send({ reason: 'Wrong link in copy' })
      .expect(200);
    expect(stop.body.stopped).toBe(1);
    expect(await service.run(c2.id)).toEqual({ status: 'paused', processed: 0 });
  });
});
