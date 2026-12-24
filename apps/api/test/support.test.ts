import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { adminAuditLog, adminUsers } from '../src/db/schema.js';
import { newId } from '../src/lib/ids.js';
import { base32Decode, hotp, timeStep } from '../src/modules/admin/totp.js';
import { JourneyRunner } from '../src/modules/notifications/journeys.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { createTestContext, lastCode, onboardedUser, signIn, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(async () => {
  await ctx.reset();
  ctx.clock.now = NOON;
});
afterAll(async () => ctx.close());

/** Midday UTC: outside the default quiet hours (22:00–08:00, learner time zone UTC). */
const NOON = new Date('2026-06-10T12:00:00Z');
const api = () => request(ctx.app);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const secrets = new Map<string, string>();

async function addAdmin(email: string, role = 'support', name = 'Sam Rivera') {
  const id = newId();
  await ctx.deps.db.insert(adminUsers).values({ id, email, name, role });
  return id;
}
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

const ask = (auth: Record<string, string>, body: Record<string, unknown>) =>
  api().post('/v1/support/tickets').set(auth).send(body);
const MESSAGE = 'My minutes ran out but I only talked for two minutes today.';

describe('learner help requests', () => {
  it('goes from the app to the team and back, with notes kept private', async () => {
    const learner = await onboardedUser(ctx);
    await ask(learner, { category: 'billing', message: 'help' }).expect(422);

    const ticket = (
      await ask(learner, {
        category: 'billing',
        message: MESSAGE,
        device: { platform: 'android', appVersion: '1.0.0' },
      }).expect(201)
    ).body;
    expect(ticket).toMatchObject({
      number: expect.any(Number),
      status: 'open',
      subject: MESSAGE,
      unread: false,
      messages: [{ from: 'learner', body: MESSAGE }],
    });

    // Another learner can't see it.
    const other = await onboardedUser(ctx, 'leo@example.com');
    await api().get(`/v1/support/tickets/${ticket.id}`).set(other).expect(404);
    await api()
      .post(`/v1/support/tickets/${ticket.id}/messages`)
      .set(other)
      .send({ message: 'hi' })
      .expect(404);

    // The team sees it in the queue, writes a note and replies.
    await addAdmin('sam@voxa.test');
    const team = await adminSignIn('sam@voxa.test');
    const queue = (await api().get('/admin/v1/support/tickets?status=open').set(team).expect(200))
      .body;
    expect(queue.counts).toEqual({ open: 1, waiting: 0, resolved: 0 });
    expect(queue.items[0]).toMatchObject({
      id: ticket.id,
      priority: 'normal',
      learner: { displayName: 'Priya', plan: 'free', childMode: false },
      assignee: null,
    });
    const detail = (await api().get(`/admin/v1/support/tickets/${ticket.id}`).set(team)).body;
    expect(detail.context).toMatchObject({ platform: 'android', appVersion: '1.0.0' });
    expect(detail.learnerProfile).toMatchObject({ nativeLanguage: 'hi', todayMinutesLimit: 5 });

    await api()
      .post(`/admin/v1/support/tickets/${ticket.id}/messages`)
      .set(team)
      .send({ message: 'Check the usage log first.', internal: true })
      .expect(200);
    const replied = (
      await api()
        .post(`/admin/v1/support/tickets/${ticket.id}/messages`)
        .set(team)
        .send({ message: 'Sorry about that! We found the problem and fixed it.' })
        .expect(200)
    ).body;
    expect(replied).toMatchObject({
      status: 'waiting',
      lastFrom: 'team',
      assignee: { name: 'Sam Rivera' },
    });
    expect(replied.messages.map((m: { from: string }) => m.from)).toEqual([
      'learner',
      'note',
      'team',
    ]);

    // The learner is told, sees the reply (signed by first name) but never the note.
    const inbox = (await api().get('/v1/notifications/inbox').set(learner)).body;
    expect(inbox.items[0]).toMatchObject({
      title: `We replied to your request #${ticket.number}`,
      deepLink: 'voxa://support',
    });
    const list = (await api().get('/v1/support/tickets').set(learner).expect(200)).body;
    expect(list).toMatchObject({ unread: 1, items: [{ id: ticket.id, unread: true }] });
    const opened = (await api().get(`/v1/support/tickets/${ticket.id}`).set(learner)).body;
    expect(opened.messages).toEqual([
      expect.objectContaining({ from: 'learner' }),
      expect.objectContaining({ from: 'team', authorName: 'Sam' }),
    ]);
    expect(JSON.stringify(opened)).not.toContain('usage log');
    expect((await api().get('/v1/support/tickets').set(learner)).body.unread).toBe(0);

    // Their answer reopens it; they can close it themselves.
    const reopened = (
      await api()
        .post(`/v1/support/tickets/${ticket.id}/messages`)
        .set(learner)
        .send({ message: 'Thank you, it works now.' })
        .expect(200)
    ).body;
    expect(reopened.status).toBe('open');
    const done = (
      await api().post(`/v1/support/tickets/${ticket.id}/resolve`).set(learner).expect(200)
    ).body;
    expect(done.status).toBe('resolved');

    const audit = await ctx.deps.db.select({ action: adminAuditLog.action }).from(adminAuditLog);
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['support.note', 'support.reply']),
    );
  });

  it('puts AI reports and children first, and checks the conversation is theirs', async () => {
    const learner = await onboardedUser(ctx);
    const { sessionId } = (
      await api().post('/v1/conversations').set(learner).send({ scenarioId: 'first_chat' })
    ).body;
    const other = await onboardedUser(ctx, 'leo@example.com');
    await ask(other, {
      category: 'report_reply',
      message: 'This reply was strange and wrong.',
      sessionId,
    }).expect(404);
    const report = (
      await ask(learner, {
        category: 'report_reply',
        message: 'Maya said my sentence was wrong but it was right.',
        sessionId,
      }).expect(201)
    ).body;

    await api().patch('/v1/me/profile').set(other).send({ ageBand: 'under_13' }).expect(200);
    const child = (
      await ask(other, { category: 'question', message: 'How do I get more stars please?' })
    ).body;

    await addAdmin('sam@voxa.test');
    const team = await adminSignIn('sam@voxa.test');
    const queue = (await api().get('/admin/v1/support/tickets').set(team)).body;
    expect(queue.items.map((t: { id: string; priority: string }) => [t.id, t.priority])).toEqual(
      expect.arrayContaining([
        [report.id, 'high'],
        [child.id, 'high'],
      ]),
    );
    expect(queue.items.find((t: { id: string }) => t.id === child.id).learner.childMode).toBe(true);
    const detail = (await api().get(`/admin/v1/support/tickets/${report.id}`).set(team)).body;
    expect(detail.context.sessionId).toBe(sessionId);
  });

  it('limits open requests per learner', async () => {
    const learner = await onboardedUser(ctx);
    for (let i = 0; i < 5; i++) {
      await ask(learner, { category: 'question', message: `Question number ${i + 1} here` }).expect(
        201,
      );
    }
    await ask(learner, { category: 'question', message: 'One more question here' }).expect(409);
  });

  it('holds replies back during quiet hours and sends them in the morning', async () => {
    const learner = await onboardedUser(ctx);
    const ticket = (await ask(learner, { category: 'technical', message: MESSAGE })).body;
    await addAdmin('sam@voxa.test');

    ctx.clock.now = new Date('2026-06-10T23:30:00Z');
    const team = await adminSignIn('sam@voxa.test');
    await api()
      .post(`/admin/v1/support/tickets/${ticket.id}/messages`)
      .set(team)
      .send({ message: 'Here is what to try.' })
      .expect(200);
    const notifications = new NotificationsService(ctx.deps, ctx.deps.push);
    const runner = new JourneyRunner(ctx.deps, notifications);
    // Sign in afresh each time: the clock jumps past the access token's lifetime.
    const replyNotices = async () =>
      (
        await api()
          .get('/v1/notifications/inbox')
          .set(bearer((await signIn(ctx)).accessToken))
          .expect(200)
      ).body.items.filter((n: { deepLink: string }) => n.deepLink === 'voxa://support');
    expect(await replyNotices()).toEqual([]);
    await runner.run();
    expect(await replyNotices()).toEqual([]);

    ctx.clock.now = new Date('2026-06-11T09:00:00Z');
    await runner.run();
    await runner.run(); // once only
    expect(await replyNotices()).toHaveLength(1);
  });
});

describe('support team tools', () => {
  it('drafts replies without sending, and respects roles', async () => {
    const learner = await onboardedUser(ctx);
    const ticket = (await ask(learner, { category: 'question', message: MESSAGE })).body;
    await addAdmin('sam@voxa.test');
    await addAdmin('mia@voxa.test', 'marketing', 'Mia');
    const team = await adminSignIn('sam@voxa.test');
    const marketing = await adminSignIn('mia@voxa.test');

    await api().get('/admin/v1/support/tickets').set(marketing).expect(403);

    await api()
      .post(`/admin/v1/support/tickets/${ticket.id}/messages`)
      .set(team)
      .send({ message: 'Secret team note', internal: true })
      .expect(200);
    const { draft } = (
      await api().post(`/admin/v1/support/tickets/${ticket.id}/draft`).set(team).expect(200)
    ).body;
    expect(draft).toContain('Hi Priya');
    expect(ctx.drafts[0]!.messages).toEqual([{ from: 'learner', body: MESSAGE }]);
    expect(
      (await api().get(`/v1/support/tickets/${ticket.id}`).set(learner)).body.messages,
    ).toHaveLength(1);

    // Only people who can answer support may be assigned.
    const mia = (await ctx.deps.db.select().from(adminUsers)).find((a) => a.name === 'Mia')!;
    await api()
      .patch(`/admin/v1/support/tickets/${ticket.id}`)
      .set(team)
      .send({ assigneeId: mia.id })
      .expect(422);
    const updated = (
      await api()
        .patch(`/admin/v1/support/tickets/${ticket.id}`)
        .set(team)
        .send({ priority: 'urgent', status: 'resolved' })
        .expect(200)
    ).body;
    expect(updated).toMatchObject({ priority: 'urgent', status: 'resolved' });
  });
});
