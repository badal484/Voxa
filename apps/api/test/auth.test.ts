import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { isGuessable } from '../src/config/env.js';
import { createTestContext, lastCode, signIn, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(() => ctx.reset());
afterAll(() => ctx.close());

const requestCode = (email: string) =>
  request(ctx.app).post('/v1/auth/email/request-code').send({ email });
const verify = (email: string, code: string) =>
  request(ctx.app).post('/v1/auth/email/verify').send({ email, code });

describe('POST /v1/auth/email/request-code', () => {
  it('sends a 6-digit code and does not reveal whether the account exists', async () => {
    const res = await requestCode('New.Person@Example.com').expect(202);
    expect(res.body).toEqual({ sent: true, expiresInSeconds: 600, resendAfterSeconds: 0 });
    expect(ctx.emails).toHaveLength(1);
    expect(ctx.emails[0]!.to).toBe('new.person@example.com');
    expect(lastCode(ctx)).toMatch(/^\d{6}$/);
  });

  it('rejects an invalid email with field errors', async () => {
    const res = await requestCode('not-an-email').expect(422);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details.fields[0].path).toBe('email');
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('enforces a resend cooldown', async () => {
    const strict = await createTestContext({ OTP_RESEND_COOLDOWN_SECONDS: '60' });
    await request(strict.app)
      .post('/v1/auth/email/request-code')
      .send({ email: 'a@example.com' })
      .expect(202);
    const res = await request(strict.app)
      .post('/v1/auth/email/request-code')
      .send({ email: 'a@example.com' })
      .expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('caps codes per email per hour', async () => {
    for (let i = 0; i < 5; i++) await requestCode('spam@example.com').expect(202);
    const res = await requestCode('spam@example.com').expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('POST /v1/auth/email/verify', () => {
  it('creates an account on first sign-in and signs in the same account later', async () => {
    const first = await signIn(ctx);
    expect(first.isNewUser).toBe(true);
    expect(first.accessToken.split('.')).toHaveLength(3);
    expect(first.refreshToken.length).toBeGreaterThanOrEqual(40);

    const second = await signIn(ctx, 'PRIYA@example.com');
    expect(second.isNewUser).toBe(false);

    const me1 = await request(ctx.app)
      .get('/v1/me')
      .set('Authorization', `Bearer ${first.accessToken}`)
      .expect(200);
    const me2 = await request(ctx.app)
      .get('/v1/me')
      .set('Authorization', `Bearer ${second.accessToken}`)
      .expect(200);
    expect(me1.body.id).toBe(me2.body.id);
  });

  it('counts wrong attempts and locks the code after the limit', async () => {
    await requestCode('priya@example.com');
    const good = lastCode(ctx);
    const wrong = good === '000000' ? '111111' : '000000';

    const r1 = await verify('priya@example.com', wrong).expect(400);
    expect(r1.body.error).toMatchObject({ code: 'OTP_INVALID', details: { attemptsLeft: 4 } });
    for (let i = 0; i < 3; i++) await verify('priya@example.com', wrong).expect(400);
    const r5 = await verify('priya@example.com', wrong).expect(429);
    expect(r5.body.error.code).toBe('OTP_TOO_MANY_ATTEMPTS');
    // Even the right code no longer works.
    await verify('priya@example.com', good).expect(429);
  });

  it('rejects an expired code', async () => {
    await requestCode('priya@example.com');
    ctx.clock.advance(11 * 60_000);
    const res = await verify('priya@example.com', lastCode(ctx)).expect(400);
    expect(res.body.error.code).toBe('OTP_EXPIRED');
  });

  it('only accepts the newest code, and only once', async () => {
    await requestCode('priya@example.com');
    const old = lastCode(ctx);
    await requestCode('priya@example.com');
    const fresh = lastCode(ctx);
    if (old !== fresh) await verify('priya@example.com', old).expect(400);
    await verify('priya@example.com', fresh).expect(200);
    await verify('priya@example.com', fresh).expect(400);
  });

  it('signs in only once when the same code is sent twice at the same time', async () => {
    await requestCode('race@example.com');
    const code = lastCode(ctx);
    const results = await Promise.all([
      verify('race@example.com', code),
      verify('race@example.com', code),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });
});

describe('refresh tokens', () => {
  it('rotates: each refresh returns a new pair', async () => {
    const pair = await signIn(ctx);
    const res = await request(ctx.app)
      .post('/v1/auth/refresh')
      .send({ refreshToken: pair.refreshToken })
      .expect(200);
    expect(res.body.refreshToken).not.toBe(pair.refreshToken);
    await request(ctx.app)
      .get('/v1/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
  });

  it('detects reuse of an old token and revokes the whole family', async () => {
    const pair = await signIn(ctx);
    const rotated = await request(ctx.app)
      .post('/v1/auth/refresh')
      .send({ refreshToken: pair.refreshToken })
      .expect(200);

    const reuse = await request(ctx.app)
      .post('/v1/auth/refresh')
      .send({ refreshToken: pair.refreshToken })
      .expect(401);
    expect(reuse.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // The attacker's or victim's newer token is now dead too.
    const after = await request(ctx.app)
      .post('/v1/auth/refresh')
      .send({ refreshToken: rotated.body.refreshToken })
      .expect(401);
    expect(after.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  });

  it('lets only one of two simultaneous refreshes win', async () => {
    const pair = await signIn(ctx);
    const send = () =>
      request(ctx.app).post('/v1/auth/refresh').send({ refreshToken: pair.refreshToken });
    const results = await Promise.all([send(), send()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('rejects unknown and expired tokens', async () => {
    await request(ctx.app)
      .post('/v1/auth/refresh')
      .send({ refreshToken: 'x'.repeat(43) })
      .expect(401);
    const pair = await signIn(ctx);
    ctx.clock.advance(31 * 86_400_000);
    const res = await request(ctx.app)
      .post('/v1/auth/refresh')
      .send({ refreshToken: pair.refreshToken })
      .expect(401);
    expect(res.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  });

  it('keeps other devices signed in when one device signs out', async () => {
    const phone = await signIn(ctx);
    const tablet = await signIn(ctx);
    await request(ctx.app)
      .post('/v1/auth/logout')
      .set('Authorization', `Bearer ${phone.accessToken}`)
      .send({ refreshToken: phone.refreshToken })
      .expect(204);
    await request(ctx.app)
      .post('/v1/auth/refresh')
      .send({ refreshToken: phone.refreshToken })
      .expect(401);
    await request(ctx.app)
      .post('/v1/auth/refresh')
      .send({ refreshToken: tablet.refreshToken })
      .expect(200);
  });
});

describe('access tokens', () => {
  it('expire after 15 minutes with a distinct code', async () => {
    const pair = await signIn(ctx);
    ctx.clock.advance(16 * 60_000);
    const res = await request(ctx.app)
      .get('/v1/me')
      .set('Authorization', `Bearer ${pair.accessToken}`)
      .expect(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('reject tampered tokens', async () => {
    const pair = await signIn(ctx);
    const [h, p] = pair.accessToken.split('.');
    const forged = `${h}.${p}.${'A'.repeat(43)}`;
    const res = await request(ctx.app)
      .get('/v1/me')
      .set('Authorization', `Bearer ${forged}`)
      .expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('store review account', () => {
  it('signs in with the fixed code, sends no email, and still limits wrong tries', async () => {
    const review = await createTestContext({
      REVIEW_ACCOUNT_EMAIL: 'Review@Voxa.test',
      REVIEW_ACCOUNT_CODE: '402816',
    });
    const ask = () =>
      request(review.app)
        .post('/v1/auth/email/request-code')
        .send({ email: 'review@voxa.test' })
        .expect(202);
    const tryCode = (code: string) =>
      request(review.app).post('/v1/auth/email/verify').send({ email: 'review@voxa.test', code });

    await ask();
    expect(review.emails).toEqual([]);
    const ok = await tryCode('402816').expect(200);
    expect(ok.body.accessToken).toBeTruthy();
    // Single use, like any code.
    expect((await tryCode('402816').expect(400)).body.error.code).toBe('OTP_INVALID');

    // Guessing is limited the same way as for everyone.
    await ask();
    for (let i = 0; i < 4; i++) await tryCode('000001').expect(400);
    expect((await tryCode('000001').expect(429)).body.error.code).toBe('OTP_TOO_MANY_ATTEMPTS');

    // Everyone else still gets an emailed, random code.
    await request(review.app)
      .post('/v1/auth/email/request-code')
      .send({ email: 'someone@voxa.test' })
      .expect(202);
    expect(review.emails).toHaveLength(1);
  });

  it('refuses half a setting, and easy codes in production', async () => {
    expect(isGuessable('123456')).toBe(true);
    expect(isGuessable('987654')).toBe(true);
    expect(isGuessable('777777')).toBe(true);
    expect(isGuessable('402816')).toBe(false);
    await expect(createTestContext({ REVIEW_ACCOUNT_EMAIL: 'r@voxa.test' })).rejects.toThrow(
      /together/,
    );
  });
});
