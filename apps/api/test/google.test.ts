import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { authIdentities, learnerProfiles, users } from '../src/db/schema.js';
import { createTestContext, signIn, type TestContext } from './helpers.js';

describe('POST /v1/auth/google', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(async () => ctx.reset());
  afterAll(async () => ctx.close());

  const google = (idToken: string) =>
    request(ctx.app)
      .post('/v1/auth/google')
      .send({ idToken, device: { platform: 'android', appVersion: '1.0.0' } });
  const token = (name: string) => `${name}-google-id-token-0000000000`;

  it('creates an account with the Google name, then signs the same person back in', async () => {
    ctx.google.tokens.set(token('new'), {
      subject: 'g-1',
      email: 'Asha@Gmail.com'.toLowerCase(),
      emailVerified: true,
      givenName: 'Asha',
    });
    const first = await google(token('new')).expect(200);
    expect(first.body.isNewUser).toBe(true);
    const me = await request(ctx.app)
      .get('/v1/me')
      .set({ Authorization: `Bearer ${first.body.accessToken}` })
      .expect(200);
    expect(me.body.email).toBe('asha@gmail.com');
    expect(me.body.profile.displayName).toBe('Asha');

    const again = await google(token('new')).expect(200);
    expect(again.body.isNewUser).toBe(false);
    expect(await ctx.deps.db.select().from(users)).toHaveLength(1);
  });

  it('joins the account someone already made with the same email', async () => {
    await signIn(ctx, 'priya@example.com');
    ctx.google.tokens.set(token('priya'), {
      subject: 'g-2',
      email: 'priya@example.com',
      emailVerified: true,
      givenName: 'Priya G',
    });
    const res = await google(token('priya')).expect(200);
    expect(res.body.isNewUser).toBe(false);
    const all = await ctx.deps.db.select().from(users);
    expect(all).toHaveLength(1);
    const linked = await ctx.deps.db
      .select()
      .from(authIdentities)
      .where(and(eq(authIdentities.provider, 'google'), eq(authIdentities.subject, 'g-2')));
    expect(linked[0]?.userId).toBe(all[0]!.id);
    // An existing name is never overwritten.
    const [profile] = await ctx.deps.db.select().from(learnerProfiles);
    expect(profile?.displayName).toBeNull();
  });

  it('never joins an account by an email Google has not verified', async () => {
    await signIn(ctx, 'priya@example.com');
    ctx.google.tokens.set(token('unverified'), {
      subject: 'g-3',
      email: 'priya@example.com',
      emailVerified: false,
      givenName: null,
    });
    const res = await google(token('unverified')).expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('refuses a token Google did not sign, and says when Google sign-in is off', async () => {
    const bad = await google(token('forged')).expect(401);
    expect(bad.body.error.code).toBe('UNAUTHENTICATED');
    ctx.google.off = true;
    const off = await google(token('any')).expect(503);
    expect(off.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('keeps a disabled account out', async () => {
    ctx.google.tokens.set(token('blocked'), {
      subject: 'g-4',
      email: 'blocked@example.com',
      emailVerified: true,
      givenName: null,
    });
    await google(token('blocked')).expect(200);
    await ctx.deps.db.update(users).set({ status: 'disabled' });
    const res = await google(token('blocked')).expect(403);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
  });
});
