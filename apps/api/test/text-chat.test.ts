import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ConversationsService } from '../src/modules/conversations/conversations.service.js';
import { toChatMessages } from '../src/modules/conversations/text-coach.js';
import { createTestContext, signIn, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(async () => ctx.reset());
afterAll(async () => ctx.close());

async function onboarded() {
  const { accessToken } = await signIn(ctx, 'priya@example.com');
  const auth = { Authorization: `Bearer ${accessToken}` };
  await request(ctx.app)
    .patch('/v1/me/profile')
    .set(auth)
    .send({
      displayName: 'Priya',
      nativeLanguage: 'hi',
      ageBand: '25_34',
      goal: 'job_interview',
      dailyMinutes: 15,
      completeOnboarding: true,
    })
    .expect(200);
  return auth;
}

const open = (auth: Record<string, string>) =>
  request(ctx.app).post('/v1/conversations/text').set(auth).send({ scenarioId: 'first_chat' });
const say = (auth: Record<string, string>, id: string, text: string) =>
  request(ctx.app).post(`/v1/conversations/${id}/messages`).set(auth).send({ text });

describe('text chat', () => {
  it('opens with the coach, keeps the chat in order and ends with feedback', async () => {
    const auth = await onboarded();
    const opened = await open(auth).expect(201);
    expect(opened.body.turns).toEqual([{ role: 'coach', text: 'Hi! How was your day?', atMs: 0 }]);
    expect(opened.body.maxMinutes).toBe(5); // the free plan's daily minutes
    expect(ctx.coach.calls[0]!.context.learner.displayName).toBe('Priya');

    const id = opened.body.sessionId as string;
    const first = await say(
      auth,
      id,
      'It was good, I am working on new project since monday.',
    ).expect(200);
    expect(first.body.turns.map((t: { role: string }) => t.role)).toEqual([
      'coach',
      'learner',
      'coach',
    ]);
    await say(auth, id, 'We are testing a payment app and I find many bugs yesterday.').expect(200);
    // The coach saw the whole chat, learner turn last.
    expect(ctx.coach.calls.at(-1)!.turns.at(-1)!.text).toContain('payment app');

    const ended = await request(ctx.app).post(`/v1/conversations/${id}/end`).set(auth).expect(200);
    expect(ended.body.queued).toBe(true);
    expect(ctx.feedbackJobs).toEqual([id]);
    const detail = await request(ctx.app).get(`/v1/conversations/${id}`).set(auth).expect(200);
    expect(detail.body.mode).toBe('text');
    expect(detail.body.stats.wordsPerMinute).toBeNull(); // typing speed isn't speaking speed
    await say(auth, id, 'One more?').expect(409);
  });

  it('keeps nothing when the coach fails, so the learner can send again', async () => {
    const auth = await onboarded();
    const id = (await open(auth).expect(201)).body.sessionId as string;
    ctx.coach.fn = () => {
      throw new Error('overloaded');
    };
    const res = await say(auth, id, 'Hello there, how are you?').expect(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    const chat = await request(ctx.app).get(`/v1/conversations/${id}/text`).set(auth).expect(200);
    expect(chat.body.turns).toHaveLength(1);
  });

  it('accepts one message at a time', async () => {
    const auth = await onboarded();
    const id = (await open(auth).expect(201)).body.sessionId as string;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    ctx.coach.fn = async () => {
      await gate;
      return 'Nice!';
    };
    const a = say(auth, id, 'First message here');
    const b = say(auth, id, 'Second message here');
    setTimeout(release, 50);
    const codes = (await Promise.all([a, b])).map((r) => r.status).sort();
    expect(codes).toEqual([200, 409]);
  });

  it("is someone else's chat: not found", async () => {
    const auth = await onboarded();
    const id = (await open(auth).expect(201)).body.sessionId as string;
    const other = await signIn(ctx, 'maria@example.com');
    await say({ Authorization: `Bearer ${other.accessToken}` }, id, 'Hi there!').expect(404);
  });

  it('ends when time is up and closes chats left open', async () => {
    const auth = await onboarded();
    const id = (await open(auth).expect(201)).body.sessionId as string;
    await say(auth, id, 'I like cooking with my family on weekends.').expect(200);
    await say(auth, id, 'My favourite dish is biryani, it takes hours.').expect(200);
    ctx.clock.now = new Date(ctx.clock.now.getTime() + 6 * 60_000);
    const late = await say(auth, id, 'Are you still there?').expect(409);
    expect(late.body.error.message).toContain("Time's up");
    expect(ctx.feedbackJobs).toEqual([id]);

    // A second chat left alone is closed by the worker sweep.
    const second = (await open(auth).expect(201)).body.sessionId as string;
    const sweeper = new ConversationsService(
      { ...ctx.deps, now: () => new Date(Date.now() + 25 * 60_000) },
      { coachContext: async () => ({ focusSkills: [], memories: [] }) },
      { allowance: async () => ({ plan: 'free', minutes: 0 }) },
    );
    expect(await sweeper.closeIdleText()).toBe(1);
    const detail = await request(ctx.app).get(`/v1/conversations/${second}`).set(auth).expect(200);
    expect(detail.body.status).toBe('completed');
  });

  it('turns the chat into alternating Claude messages', () => {
    expect(toChatMessages([])).toEqual([
      { role: 'user', content: '[The learner opened the chat.]' },
    ]);
    expect(
      toChatMessages([
        { role: 'coach', text: 'Hi!', atMs: 0 },
        { role: 'learner', text: 'Hello', atMs: 1 },
        { role: 'learner', text: 'again', atMs: 2 },
      ]),
    ).toEqual([
      { role: 'user', content: '[The learner opened the chat.]' },
      { role: 'assistant', content: 'Hi!' },
      { role: 'user', content: 'Hello\nagain' },
    ]);
  });
});
