import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { parentalConsents, users } from '../src/db/schema.js';
import { purgeDeletedAccounts } from '../src/modules/users/purge.js';
import { createTestContext, lastCode, onboardedUser, signIn, type TestContext } from './helpers.js';

describe('parental consent for children', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(async () => ctx.reset());
  afterAll(async () => ctx.close());

  async function child() {
    const auth = await onboardedUser(ctx, 'kid@example.com');
    await request(ctx.app)
      .patch('/v1/me/profile')
      .set(auth)
      .send({ ageBand: 'under_13' })
      .expect(200);
    return auth;
  }
  const talk = (auth: Record<string, string>) =>
    request(ctx.app).post('/v1/conversations').set(auth).send({ scenarioId: 'first_chat' });
  async function askParent(auth: Record<string, string>) {
    ctx.emails.length = 0;
    const res = await request(ctx.app)
      .post('/v1/me/parental-consent')
      .set(auth)
      .send({ parentEmail: 'Parent@Example.com' })
      .expect(200);
    const mail = ctx.emails.at(-1)!;
    const link = mail.text.match(/http:\/\/localhost:4000(\/parent\/consent\/[A-Za-z0-9_-]+)/)?.[1];
    if (!link) throw new Error('no consent link');
    return { res, mail, link };
  }

  it('adults need nothing; a child needs a parent before talking to the coach', async () => {
    const adult = await onboardedUser(ctx);
    const me = await request(ctx.app).get('/v1/me').set(adult).expect(200);
    expect(me.body.parentalConsent).toEqual({ status: 'not_needed', parentEmail: null });
    await request(ctx.app)
      .post('/v1/me/parental-consent')
      .set(adult)
      .send({ parentEmail: 'parent@example.com' })
      .expect(400);

    const kid = await child();
    expect((await request(ctx.app).get('/v1/me').set(kid)).body.parentalConsent.status).toBe(
      'needed',
    );
    const blocked = await talk(kid).expect(403);
    expect(blocked.body.error.code).toBe('PARENTAL_CONSENT_REQUIRED');
    const text = await request(ctx.app)
      .post('/v1/conversations/text')
      .set(kid)
      .send({ scenarioId: 'first_chat' })
      .expect(403);
    expect(text.body.error.code).toBe('PARENTAL_CONSENT_REQUIRED');
  });

  it('emails the parent a page where they say yes, then can withdraw', async () => {
    const kid = await child();
    const { res, mail, link } = await askParent(kid);
    expect(res.body).toEqual({ status: 'pending', parentEmail: 'p•••@example.com' });
    expect(mail.to).toBe('parent@example.com');
    expect(mail.text).toContain('What we keep');

    const page = await request(ctx.app).get(link).expect(200);
    expect(page.headers['content-type']).toMatch(/html/);
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.text).toContain('Yes, they can use Voxa');
    expect(page.text).not.toContain('kid@example.com');

    const yes = await request(ctx.app)
      .post(link)
      .type('form')
      .send({ action: 'approve' })
      .expect(200);
    expect(yes.text).toContain('can now talk to the coach');
    expect((await request(ctx.app).get('/v1/me').set(kid)).body.parentalConsent.status).toBe(
      'granted',
    );
    await talk(kid).expect(201);

    await request(ctx.app).post(link).type('form').send({ action: 'refuse' }).expect(200);
    expect((await talk(kid).expect(403)).body.error.message).toContain('not agreed');
    // The child can't ask again around the parent's no.
    await request(ctx.app)
      .post('/v1/me/parental-consent')
      .set(kid)
      .send({ parentEmail: 'other@example.com' })
      .expect(403);
  });

  it("refuses the child's own email, limits resends, and a resend replaces the old link", async () => {
    const kid = await child();
    await request(ctx.app)
      .post('/v1/me/parental-consent')
      .set(kid)
      .send({ parentEmail: 'kid@example.com' })
      .expect(422);
    const first = await askParent(kid);
    const second = await askParent(kid);
    await request(ctx.app).get(first.link).expect(404);
    await request(ctx.app).get(second.link).expect(200);
    await askParent(kid);
    await request(ctx.app)
      .post('/v1/me/parental-consent')
      .set(kid)
      .send({ parentEmail: 'parent@example.com' })
      .expect(429);
    await request(ctx.app).get('/parent/consent/not-a-real-token-at-all-0000').expect(404);
  });

  it('lets the parent delete the account for good', async () => {
    const kid = await child();
    const { link } = await askParent(kid);
    // Deleting needs the tick box.
    await request(ctx.app).post(link).type('form').send({ action: 'delete' }).expect(422);
    const gone = await request(ctx.app)
      .post(link)
      .type('form')
      .send({ action: 'delete', confirm: 'yes' })
      .expect(200);
    expect(gone.text).toContain('being deleted');
    await request(ctx.app).get(link).expect(404);

    // Signing in again can't bring it back.
    await request(ctx.app).post('/v1/auth/email/request-code').send({ email: 'kid@example.com' });
    const res = await request(ctx.app)
      .post('/v1/auth/email/verify')
      .send({ email: 'kid@example.com', code: lastCode(ctx) })
      .expect(403);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');

    const { deleted } = await purgeDeletedAccounts(ctx.deps);
    expect(deleted).toBe(1);
    expect(
      await ctx.deps.db.select().from(users).where(eq(users.email, 'kid@example.com')),
    ).toEqual([]);
    expect(await ctx.deps.db.select().from(parentalConsents)).toEqual([]);
  });

  it("puts the consent in the child's data export, without the link", async () => {
    const kid = await child();
    await askParent(kid);
    ctx.emails.length = 0;
    await request(ctx.app).post('/v1/me/export').set(kid).expect(202);
    const file = ctx.emails[0]!.attachments![0]!;
    const data = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
    expect(data.parentalConsent).toEqual([
      expect.objectContaining({ parentEmail: 'parent@example.com', status: 'pending' }),
    ]);
    expect(JSON.stringify(data)).not.toContain('tokenHash');
  });

  it('still signs in a learner whose account is waiting for deletion normally', async () => {
    await signIn(ctx, 'normal@example.com');
    await ctx.deps.db
      .update(users)
      .set({ status: 'pending_deletion', deletionRequestedAt: ctx.clock.now });
    await signIn(ctx, 'normal@example.com');
  });
});
