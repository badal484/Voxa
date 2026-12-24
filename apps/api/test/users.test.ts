import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { learnerProfiles, supportMessages, supportTickets, users } from '../src/db/schema.js';
import { purgeDeletedAccounts } from '../src/modules/users/purge.js';
import { newId } from '../src/lib/ids.js';
import { createTestContext, onboardedUser, signIn, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(() => ctx.reset());
afterAll(() => ctx.close());

describe('/v1/me', () => {
  it('requires sign-in', async () => {
    const res = await request(ctx.app).get('/v1/me').expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('returns the account with default coach settings', async () => {
    const { accessToken } = await signIn(ctx);
    const res = await request(ctx.app)
      .get('/v1/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(res.body).toMatchObject({
      email: 'priya@example.com',
      teenMode: false,
      childMode: false,
      profile: {
        coach: 'maya',
        correctionStyle: 'balanced',
        nativeLanguage: null,
        onboardingCompletedAt: null,
      },
    });
  });

  it('saves onboarding answers step by step and completes onboarding', async () => {
    const { accessToken } = await signIn(ctx);
    const patch = (body: object) =>
      request(ctx.app)
        .patch('/v1/me/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(body);

    await patch({ nativeLanguage: 'hi', displayName: 'Priya' }).expect(200);

    const early = await patch({ completeOnboarding: true }).expect(422);
    expect(early.body.error.details.fields.map((f: { path: string }) => f.path)).toEqual([
      'ageBand',
      'goal',
      'dailyMinutes',
    ]);

    const done = await patch({
      ageBand: '25_34',
      goal: 'job_interview',
      jobTitle: 'Software tester',
      dailyMinutes: 15,
      reminderTime: '19:00',
      timezone: 'Asia/Kolkata',
      completeOnboarding: true,
    }).expect(200);
    expect(done.body.profile).toMatchObject({
      nativeLanguage: 'hi',
      goal: 'job_interview',
      dailyMinutes: 15,
    });
    expect(done.body.profile.onboardingCompletedAt).toBeTruthy();
  });

  it('refuses fields the client must not set, and unknown values', async () => {
    const { accessToken } = await signIn(ctx);
    const patch = (body: object) =>
      request(ctx.app)
        .patch('/v1/me/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(body);
    await patch({ score: 95 }).expect(422);
    await patch({ nativeLanguage: 'klingon' }).expect(422);
    await patch({ reminderTime: '25:00' }).expect(422);
    await patch({}).expect(422);
  });

  it('turns on teen mode for 13–17', async () => {
    const { accessToken } = await signIn(ctx);
    const res = await request(ctx.app)
      .patch('/v1/me/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ ageBand: '13_17' })
      .expect(200);
    expect(res.body.teenMode).toBe(true);
  });

  it('schedules deletion, signs out everywhere, and signing in again cancels it', async () => {
    const pair = await signIn(ctx);
    const del = await request(ctx.app)
      .delete('/v1/me')
      .set('Authorization', `Bearer ${pair.accessToken}`)
      .expect(202);
    expect(del.body).toEqual({ deletionScheduled: true, graceDays: 30 });
    await request(ctx.app)
      .post('/v1/auth/refresh')
      .send({ refreshToken: pair.refreshToken })
      .expect(401);

    const again = await signIn(ctx);
    expect(again.isNewUser).toBe(false);
    await request(ctx.app)
      .get('/v1/me')
      .set('Authorization', `Bearer ${again.accessToken}`)
      .expect(200);
  });
});

describe('POST /v1/me/export', () => {
  it("emails the learner all their data, without secrets, notes or anyone else's data", async () => {
    const other = await onboardedUser(ctx, 'other@example.com');
    await request(ctx.app)
      .post('/v1/support/tickets')
      .set(other)
      .send({ category: 'question', message: 'Someone else asking a question' })
      .expect(201);

    const auth = await onboardedUser(ctx, 'priya@example.com');
    await request(ctx.app)
      .post('/v1/notifications/devices')
      .set(auth)
      .send({ token: 'push-token-secret-123', platform: 'android', appVersion: '1.0.0' })
      .expect((r) => expect(r.status).toBeLessThan(300));
    const ticket = await request(ctx.app)
      .post('/v1/support/tickets')
      .set(auth)
      .send({ category: 'billing', message: 'My minutes ran out early today' })
      .expect(201);
    await ctx.deps.db.insert(supportMessages).values({
      id: newId(),
      ticketId: ticket.body.id,
      author: 'note',
      body: 'Internal: checked usage',
      createdAt: ctx.clock.now,
    });
    ctx.emails.length = 0;

    const res = await request(ctx.app).post('/v1/me/export').set(auth).expect(202);
    expect(res.body.sentTo).toBe('priya@example.com');
    expect(ctx.emails).toHaveLength(1);
    const mail = ctx.emails[0]!;
    expect(mail.to).toBe('priya@example.com');
    const file = mail.attachments![0]!;
    expect(file.filename).toMatch(/^voxa-data-\d{4}-\d{2}-\d{2}\.json$/);
    const json = Buffer.from(file.content, 'base64').toString('utf8');
    const data = JSON.parse(json);

    expect(data.format).toBe('voxa-data-export-1');
    expect(data.account.email).toBe('priya@example.com');
    expect(data.profile).toMatchObject({ displayName: 'Priya', nativeLanguage: 'hi' });
    expect(data.devices).toEqual([expect.objectContaining({ platform: 'android' })]);
    expect(data.helpRequests).toHaveLength(1);
    expect(data.helpRequests[0].messages.map((m: { body: string }) => m.body)).toEqual([
      'My minutes ran out early today',
    ]);
    expect(json).not.toContain('push-token-secret-123');
    expect(json).not.toContain('Internal: checked usage');
    expect(json).not.toContain('Someone else');
    expect(json).not.toContain('other@example.com');

    const again = await request(ctx.app).post('/v1/me/export').set(auth).expect(429);
    expect(again.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('account deletion after the grace period', () => {
  const DAY = 86_400_000;
  const rows = async (email: string) => {
    const [u] = await ctx.deps.db.select().from(users).where(eq(users.email, email));
    if (!u) return null;
    const profile = await ctx.deps.db
      .select()
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, u.id));
    const tickets = await ctx.deps.db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, u.id));
    return { profile: profile.length, tickets: tickets.length };
  };

  it('deletes everything after 30 days, and only for accounts that asked', async () => {
    const start = new Date('2026-06-01T12:00:00Z');
    ctx.clock.now = start;
    const keep = await onboardedUser(ctx, 'stays@example.com');
    const leave = await onboardedUser(ctx, 'leaves@example.com');
    await request(ctx.app)
      .post('/v1/support/tickets')
      .set(leave)
      .send({ category: 'account', message: 'Please delete my account soon' })
      .expect(201);
    await request(ctx.app).delete('/v1/me').set(leave).expect(202);
    expect(keep).toBeTruthy();

    ctx.clock.now = new Date(start.getTime() + 29 * DAY);
    expect(await purgeDeletedAccounts(ctx.deps)).toEqual({ deleted: 0, waiting: 0 });
    expect(await rows('leaves@example.com')).toEqual({ profile: 1, tickets: 1 });

    ctx.clock.now = new Date(start.getTime() + 31 * DAY);
    expect(await purgeDeletedAccounts(ctx.deps)).toEqual({ deleted: 1, waiting: 0 });
    expect(await rows('leaves@example.com')).toBeNull();
    expect(await rows('stays@example.com')).toEqual({ profile: 1, tickets: 0 });
  });

  it('waits when RevenueCat cannot delete its copy, then finishes', async () => {
    ctx.clock.now = new Date('2026-06-01T12:00:00Z');
    const leave = await onboardedUser(ctx, 'leaves@example.com');
    await request(ctx.app).delete('/v1/me').set(leave).expect(202);
    ctx.clock.now = new Date(ctx.clock.now.getTime() + 31 * DAY);
    const deps = { ...ctx.deps, env: { ...ctx.deps.env, REVENUECAT_SECRET_KEY: 'sk_test_123456' } };
    const calls: string[] = [];
    const down = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method} ${url}`);
      return new Response('', { status: 503 });
    }) as typeof fetch;
    expect(await purgeDeletedAccounts(deps, down)).toEqual({ deleted: 0, waiting: 1 });
    expect(await rows('leaves@example.com')).not.toBeNull();
    expect(calls[0]).toMatch(/^DELETE https:\/\/api\.revenuecat\.com\/v1\/subscribers\//);

    const up = (async () => new Response('{}', { status: 200 })) as typeof fetch;
    expect(await purgeDeletedAccounts(deps, up)).toEqual({ deleted: 1, waiting: 0 });
  });
});
