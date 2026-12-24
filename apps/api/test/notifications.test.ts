import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { conversationSessions, deviceTokens, users } from '../src/db/schema.js';
import { newId } from '../src/lib/ids.js';
import { decide, inQuietHours, type GateInput } from '../src/modules/notifications/gatekeeper.js';
import {
  JourneyRunner,
  journeyMessages,
  type JourneySnapshot,
} from '../src/modules/notifications/journeys.js';
import {
  localTime,
  NotificationsService,
} from '../src/modules/notifications/notifications.service.js';
import { badVariables, fillVariables } from '../src/modules/notifications/templates.js';
import { createTestContext, onboardedUser, type TestContext } from './helpers.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOON = new Date('2026-06-10T12:00:00Z');

const gate = (over: Partial<GateInput> = {}): GateInput => ({
  category: 'reminders',
  pushEnabled: true,
  marketingConsent: false,
  teen: false,
  holdout: false,
  localTime: '12:00',
  quietStart: '22:00',
  quietEnd: '08:00',
  deferrable: true,
  hasDevice: true,
  pushesToday: 0,
  marketingToday: 0,
  marketingThisWeek: 0,
  ignoredInARow: 0,
  remindersLast2Days: 0,
  ...over,
});

describe('gatekeeper', () => {
  it('handles quiet hours that cross midnight', () => {
    expect(inQuietHours('23:30', '22:00', '08:00')).toBe(true);
    expect(inQuietHours('07:59', '22:00', '08:00')).toBe(true);
    expect(inQuietHours('08:00', '22:00', '08:00')).toBe(false);
    expect(inQuietHours('13:00', '12:00', '14:00')).toBe(true);
    expect(inQuietHours('13:00', '00:00', '00:00')).toBe(false);
  });

  it('local time follows daylight saving', () => {
    expect(localTime(new Date('2026-01-15T12:00:00Z'), 'Europe/London')).toBe('12:00');
    expect(localTime(new Date('2026-07-15T12:00:00Z'), 'Europe/London')).toBe('13:00');
    expect(localTime(new Date('2026-07-15T12:00:00Z'), 'Asia/Kolkata')).toBe('17:30');
  });

  it('applies consent, quiet hours, caps, fatigue and holdout', () => {
    expect(decide(gate())).toEqual({ action: 'send', push: true, inbox: true });
    expect(decide(gate({ localTime: '23:00' }))).toEqual({
      action: 'defer',
      reason: 'quiet_hours',
    });
    expect(decide(gate({ pushesToday: 2 }))).toEqual({ action: 'suppress', reason: 'daily_cap' });
    expect(decide(gate({ pushEnabled: false }))).toEqual({
      action: 'suppress',
      reason: 'category_off',
    });
    expect(decide(gate({ holdout: true }))).toEqual({ action: 'suppress', reason: 'holdout' });
    expect(decide(gate({ ignoredInARow: 5, remindersLast2Days: 1 }))).toEqual({
      action: 'suppress',
      reason: 'fatigue',
    });

    // Marketing needs consent, never reaches teens, and is capped separately.
    expect(decide(gate({ category: 'offers' }))).toEqual({
      action: 'suppress',
      reason: 'no_consent',
    });
    expect(decide(gate({ category: 'offers', marketingConsent: true, teen: true }))).toEqual({
      action: 'suppress',
      reason: 'teen',
    });
    expect(
      decide(gate({ category: 'offers', marketingConsent: true, marketingThisWeek: 3 })),
    ).toEqual({
      action: 'send',
      push: false,
      inbox: true,
      note: 'marketing_cap',
    });

    // Account messages ignore caps and holdout; urgent ones go out in quiet hours, silently.
    expect(
      decide(gate({ category: 'account', holdout: true, pushesToday: 9, pushEnabled: false })),
    ).toEqual({
      action: 'send',
      push: true,
      inbox: true,
    });
    expect(decide(gate({ category: 'progress', localTime: '23:00', deferrable: false }))).toEqual({
      action: 'send',
      push: false,
      inbox: true,
      note: 'quiet_hours',
    });
  });

  it('checks campaign variables', () => {
    expect(fillVariables('Hi {{ name }}!', { name: 'Ana' })).toBe('Hi Ana!');
    expect(badVariables('Hi {{name}}')).toEqual([]);
    expect(badVariables('Hi {{first_name}} {{name')).toEqual(['{{first_name}}', '{{ (not closed)']);
  });
});

describe('journeys', () => {
  const snap = (over: Partial<JourneySnapshot> = {}): JourneySnapshot => ({
    userId: 'u',
    name: 'Priya',
    createdAt: new Date(NOON.getTime() - 30 * DAY),
    localDate: '2026-06-10',
    localHour: 19,
    reminderHour: 19,
    dailyMinutes: 10,
    lastPracticeAt: new Date(NOON.getTime() - DAY),
    lastPracticeDate: '2026-06-09',
    practisedToday: false,
    streak: 4,
    reviewsDue: 0,
    focus: null,
    lastAssessment: null,
    trials: [],
    billingIssues: [],
    supportReplies: [],
    pendingOffers: [],
    localReminders: false,
    ...over,
  });
  const keys = (s: JourneySnapshot) => journeyMessages(s, NOON).map((m) => m.templateKey);

  it('reminds at the learner hour, unless they already practised', () => {
    expect(keys(snap())).toEqual(['daily_reminder']);
    expect(keys(snap({ reviewsDue: 5 }))).toEqual(['review_due']);
    expect(keys(snap({ practisedToday: true }))).toEqual([]);
    expect(keys(snap({ localHour: 10 }))).toEqual([]);
    // The phone schedules its own daily reminder: no second one from the server.
    expect(keys(snap({ localReminders: true }))).toEqual([]);
    expect(keys(snap({ localReminders: true, reviewsDue: 5 }))).toEqual([]);
  });

  it('protects streaks in the evening and backs off for lapsed learners', () => {
    expect(keys(snap({ localHour: 20, reminderHour: 9 }))).toEqual(['streak_protect']);
    expect(keys(snap({ localHour: 20, reminderHour: 9, streak: 2 }))).toEqual([]);
    const lapsed = (days: number) =>
      snap({ lastPracticeAt: new Date(NOON.getTime() - days * DAY - HOUR) });
    expect(keys(lapsed(3))).toEqual(['lapsed']);
    expect(keys(lapsed(5))).toEqual([]);
    expect(keys(lapsed(120))).toEqual([]);
  });

  it('warns before a trial renews, whatever the hour', () => {
    const s = snap({
      localHour: 4,
      trials: [{ id: 't', expiresAt: new Date(NOON.getTime() + DAY) }],
    });
    expect(journeyMessages(s, NOON)).toEqual([
      expect.objectContaining({ templateKey: 'trial_ending', dedupeKey: 'trial_ending:t' }),
    ]);
  });
});

describe('notification API and delivery', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(async () => {
    await ctx.reset();
    ctx.clock.now = NOON;
  });
  afterAll(async () => ctx.close());

  const service = () => new NotificationsService(ctx.deps, ctx.deps.push);
  const uid = async () => (await ctx.deps.db.select({ id: users.id }).from(users))[0]!.id;
  const register = (auth: Record<string, string>, token = 'fcm-token-aaaaaaaa', timezone = 'UTC') =>
    request(ctx.app)
      .post('/v1/notifications/devices')
      .set(auth)
      .send({ token, platform: 'android', appVersion: '1.0.0', timezone })
      .expect(201);

  it('delivers once to the inbox and device, and tracks reads', async () => {
    const auth = await onboardedUser(ctx);
    await register(auth);
    const id = await uid();
    const req = { templateKey: 'checkin_due' as const, dedupeKey: 'checkin:1' };
    expect(await service().notify(id, req)).toMatchObject({ status: 'sent', pushed: true });
    expect(await service().notify(id, req)).toEqual({ status: 'duplicate' });
    expect(ctx.pushes.sent).toHaveLength(1);
    expect(ctx.pushes.sent[0]!.message).toMatchObject({
      deepLink: 'voxa://checkin',
      channel: 'progress',
    });

    const inbox = await request(ctx.app).get('/v1/notifications/inbox').set(auth).expect(200);
    expect(inbox.body).toMatchObject({
      unread: 1,
      items: [{ title: 'Your progress check-in is ready' }],
    });
    await request(ctx.app)
      .post(`/v1/notifications/${inbox.body.items[0].id}/opened`)
      .set(auth)
      .expect(204);
    expect((await request(ctx.app).get('/v1/notifications/inbox').set(auth)).body.unread).toBe(0);
  });

  it('respects preferences and marks dead tokens', async () => {
    const auth = await onboardedUser(ctx);
    await register(auth, 'dead-token-bbbbbbbb');
    const id = await uid();
    const prefs = await request(ctx.app)
      .put('/v1/notifications/preferences')
      .set(auth)
      .send({ categories: { reminders: { push: false }, account: { push: false } } })
      .expect(200);
    expect(prefs.body.categories.reminders.push).toBe(false);
    expect(prefs.body.categories.account.push).toBe(true);
    expect(
      await service().notify(id, {
        templateKey: 'daily_reminder',
        vars: { minutes: 10 },
        dedupeKey: 'd1',
      }),
    ).toEqual({
      status: 'suppressed',
      reason: 'category_off',
    });
    expect(
      await service().notify(id, {
        templateKey: 'offer_available',
        vars: { title: 'x', label: 'y' },
        dedupeKey: 'o1',
      }),
    ).toEqual({
      status: 'suppressed',
      reason: 'no_consent',
    });

    ctx.pushes.dead.add('dead-token-bbbbbbbb');
    expect(
      await service().notify(id, { templateKey: 'billing_issue', dedupeKey: 'b1' }),
    ).toMatchObject({
      status: 'sent',
      pushed: false,
    });
    const [device] = await ctx.deps.db.select().from(deviceTokens);
    expect(device?.invalidAt).not.toBeNull();
  });

  it('waits for daytime in the learner time zone', async () => {
    const auth = await onboardedUser(ctx);
    await register(auth, 'fcm-token-cccccccc', 'Asia/Tokyo'); // 21:00 there
    const id = await uid();
    ctx.clock.advance(2 * HOUR); // 23:00 in Tokyo
    expect(
      await service().notify(id, { templateKey: 'checkin_due', dedupeKey: 'c', deferrable: true }),
    ).toEqual({
      status: 'deferred',
      reason: 'quiet_hours',
    });
  });

  it('runs the hourly journeys for real learners', async () => {
    const auth = await onboardedUser(ctx);
    await register(auth);
    const id = await uid();
    await request(ctx.app)
      .put('/v1/notifications/preferences')
      .set(auth)
      .send({ reminderTime: '12:00' })
      .expect(200);
    await ctx.deps.db.insert(conversationSessions).values({
      id: newId(),
      userId: id,
      scenarioId: 'first_chat',
      roomName: 'r1',
      status: 'completed',
      startedAt: new Date(NOON.getTime() - DAY),
      durationSeconds: 300,
      createdAt: new Date(NOON.getTime() - DAY),
    });
    const runner = new JourneyRunner(ctx.deps, service());
    expect(await runner.run()).toEqual({ learners: 1, sent: 1 });
    expect(await runner.run()).toEqual({ learners: 1, sent: 0 });
    expect(ctx.pushes.sent[0]!.message.title).toBe('Your 15-minute session is ready');
  });
});
