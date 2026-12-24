import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cancelFeedback, notebookCards, wordLookups } from '../src/db/schema.js';
import { transcriptStats } from '../src/modules/conversations/transcript.js';
import { createTestContext, onboardedUser, type TestContext } from './helpers.js';

const INTERNAL = { Authorization: 'Bearer test-internal-key-that-is-long-enough-123456' };

describe('tap a word, cancel reasons, coach choice', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(async () => ctx.reset());
  afterAll(async () => ctx.close());

  it('explains a word in the learner’s language and asks Claude only once', async () => {
    const auth = await onboardedUser(ctx);
    const first = await request(ctx.app)
      .post('/v1/words/lookup')
      .set(auth)
      .send({ word: 'Project' })
      .expect(200);
    expect(first.body).toMatchObject({ word: 'project', translation: '(Hindi)' });
    await request(ctx.app).post('/v1/words/lookup').set(auth).send({ word: 'project' }).expect(200);
    expect(ctx.words).toHaveLength(1);
    expect(ctx.words[0]).toMatchObject({
      word: 'project',
      languageName: 'Hindi',
      childMode: false,
    });
    const cached = await ctx.deps.db.select().from(wordLookups);
    expect(cached).toHaveLength(1);
  });

  it('refuses anything that is not one word', async () => {
    const auth = await onboardedUser(ctx);
    for (const word of ['two words', '', 'x'.repeat(41), '<script>']) {
      await request(ctx.app).post('/v1/words/lookup').set(auth).send({ word }).expect(422);
    }
    expect(ctx.words).toHaveLength(0);
  });

  it('saves a word to the notebook once', async () => {
    const auth = await onboardedUser(ctx);
    const body = { word: 'deadline', meaning: 'The time by which something must be done.' };
    await request(ctx.app).post('/v1/words/save').set(auth).send(body).expect(204);
    await request(ctx.app).post('/v1/words/save').set(auth).send(body).expect(204);
    const cards = await ctx.deps.db.select().from(notebookCards);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ category: 'vocabulary', corrected: 'deadline' });
  });

  it('keeps an optional cancel reason with the plan', async () => {
    const auth = await onboardedUser(ctx);
    await request(ctx.app)
      .post('/v1/billing/cancel-feedback')
      .set(auth)
      .send({ reason: 'too_expensive', note: 'Student budget' })
      .expect(204);
    await request(ctx.app)
      .post('/v1/billing/cancel-feedback')
      .set(auth)
      .send({ reason: 'because' })
      .expect(422);
    const rows = await ctx.deps.db.select().from(cancelFeedback);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      plan: 'free',
      reason: 'too_expensive',
      note: 'Student budget',
    });
  });

  it('tells the voice agent which coach the learner chose', async () => {
    const auth = await onboardedUser(ctx);
    await request(ctx.app).patch('/v1/me/profile').set(auth).send({ coach: 'grace' }).expect(200);
    const started = await request(ctx.app)
      .post('/v1/conversations')
      .set(auth)
      .send({ scenarioId: 'first_chat' })
      .expect(201);
    const res = await request(ctx.app)
      .get(`/internal/v1/sessions/${started.body.sessionId}/context`)
      .set(INTERNAL)
      .expect(200);
    expect(res.body.learner.coach).toBe('grace');
  });

  it('works out how much of the conversation the learner spoke', () => {
    const stats = transcriptStats(
      [
        { role: 'coach', text: 'Tell me about yourself please', atMs: 0 },
        { role: 'learner', text: 'I am a tester from Pune and I love it here', atMs: 1 },
      ],
      120,
    );
    expect(stats.talkShare).toBe(69);
    expect(transcriptStats([], null).talkShare).toBeNull();
  });
});
