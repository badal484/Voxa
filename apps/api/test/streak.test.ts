import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { conversationSessions, entitlementGrants, users } from '../src/db/schema.js';
import { bestStreak, daysToFreeze, streakWithFreezes } from '../src/lib/days.js';
import { newId } from '../src/lib/ids.js';
import { createTestContext, onboardedUser, signIn, type TestContext } from './helpers.js';

const set = (...days: string[]) => new Set(days);

describe('streak rules', () => {
  const run = set('2026-06-07', '2026-06-08', '2026-06-09');
  it('counts days in a row, ending today or yesterday', () => {
    expect(streakWithFreezes(run, set(), '2026-06-09')).toBe(3);
    expect(streakWithFreezes(run, set(), '2026-06-10')).toBe(3);
    expect(streakWithFreezes(run, set(), '2026-06-11')).toBe(0);
  });
  it('bridges frozen days without counting them', () => {
    expect(streakWithFreezes(run, set('2026-06-10'), '2026-06-11')).toBe(3);
    expect(streakWithFreezes(set(...run, '2026-06-11'), set('2026-06-10'), '2026-06-11')).toBe(4);
  });
  it('freezes only a gap that ends yesterday, fits, and follows a real streak', () => {
    expect(daysToFreeze(run, set(), '2026-06-11', 1)).toEqual(['2026-06-10']);
    expect(daysToFreeze(run, set(), '2026-06-12', 1)).toEqual([]); // two days missed, one freeze
    expect(daysToFreeze(run, set(), '2026-06-12', 2)).toEqual(['2026-06-11', '2026-06-10']);
    expect(daysToFreeze(run, set(), '2026-06-10', 1)).toEqual([]); // nothing missed yet
    expect(daysToFreeze(set('2026-06-09'), set(), '2026-06-11', 1)).toEqual([]); // 1-day streak
  });
  it('remembers the best streak', () => {
    expect(bestStreak(set(...run, '2026-06-20', '2026-06-21'), set())).toBe(3);
    expect(bestStreak(set(...run, '2026-06-11'), set('2026-06-10'))).toBe(4);
  });
});

describe('GET /v1/plan/today streak', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(async () => ctx.reset());
  afterAll(async () => ctx.close());

  const DAY = 86_400_000;
  const practise = async (userId: string, at: Date) =>
    ctx.deps.db.insert(conversationSessions).values({
      id: newId(),
      userId,
      scenarioId: 'first_chat',
      roomName: `r-${at.getTime()}`,
      status: 'completed',
      startedAt: at,
      durationSeconds: 300,
      createdAt: at,
    });
  const today = async () =>
    (
      await request(ctx.app)
        .get('/v1/plan/today')
        .set({ Authorization: `Bearer ${(await signIn(ctx)).accessToken}` })
        .expect(200)
    ).body.streak;

  it('uses a freeze for a missed day, once, then welcomes the learner back after a long gap', async () => {
    const start = new Date('2026-06-01T12:00:00Z');
    ctx.clock.now = start;
    await onboardedUser(ctx);
    const [u] = await ctx.deps.db.select({ id: users.id }).from(users);
    for (let i = 0; i < 5; i++) await practise(u!.id, new Date(start.getTime() + i * DAY));

    // Missed 6 June; it's 7 June: the free plan's one freeze covers it.
    ctx.clock.now = new Date(start.getTime() + 6 * DAY);
    const frozen = await today();
    expect(frozen).toMatchObject({
      days: 5,
      best: 5,
      practisedToday: false,
      freezesLeft: 0,
      freezesPerMonth: 1,
      event: { type: 'frozen', id: 'frozen:2026-06-06', days: 1 },
    });
    expect((await today()).freezesLeft).toBe(0); // asking again uses nothing more

    // Back on 7 June: the streak goes on.
    await practise(u!.id, ctx.clock.now);
    expect(await today()).toMatchObject({ days: 6, practisedToday: true, event: null });

    // Away until 20 June: no freezes left this month, so the streak ends.
    ctx.clock.now = new Date(start.getTime() + 19 * DAY);
    expect(await today()).toMatchObject({
      days: 0,
      best: 6,
      event: { type: 'lost', id: 'lost:2026-06-07', previous: 6, daysAway: 13 },
    });
  });

  it('gives Pro learners two freezes a month', async () => {
    const start = new Date('2026-06-01T12:00:00Z');
    ctx.clock.now = start;
    await onboardedUser(ctx);
    const [u] = await ctx.deps.db.select({ id: users.id }).from(users);
    await ctx.deps.db.insert(entitlementGrants).values({
      id: newId(),
      userId: u!.id,
      plan: 'pro',
      reason: 'support',
      startsAt: start,
      expiresAt: new Date(start.getTime() + 60 * DAY),
    });
    for (let i = 0; i < 3; i++) await practise(u!.id, new Date(start.getTime() + i * DAY));
    // Missed 4 and 5 June.
    ctx.clock.now = new Date(start.getTime() + 5 * DAY);
    expect(await today()).toMatchObject({
      days: 3,
      freezesLeft: 0,
      freezesPerMonth: 2,
      event: { type: 'frozen', days: 2 },
    });
  });
});
