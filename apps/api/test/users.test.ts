import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, signIn, type TestContext } from './helpers.js';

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
