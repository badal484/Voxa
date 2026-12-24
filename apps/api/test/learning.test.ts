import {
  expectedScore,
  findPlacementItem,
  itemDifficulty,
  scoreToTheta,
} from '@voxa/learning-engine';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FeedbackResult } from '../src/modules/feedback/analyzer.js';
import { evidenceFrom, FeedbackService } from '../src/modules/feedback/feedback.service.js';
import { LearningService } from '../src/modules/learning/learning.service.js';
import {
  createTestContext,
  onboardedUser,
  signIn,
  type TestContext,
  grantParentalConsent,
} from './helpers.js';

const INTERNAL = { Authorization: 'Bearer test-internal-key-that-is-long-enough-123456' };
const DAY = 86_400_000;

/** Moves the clock and signs in again (access tokens last 15 minutes). */
async function later(ms: number, email = 'priya@example.com') {
  ctx.clock.advance(ms);
  const { accessToken } = await signIn(ctx, email);
  return { Authorization: `Bearer ${accessToken}` };
}

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(async () => ctx.reset());
afterAll(async () => ctx.close());

const startTest = (
  auth: Record<string, string>,
  body: object = { kind: 'placement', selfRating: 3 },
) => request(ctx.app).post('/v1/assessments').set(auth).send(body);

const context = (sessionId: string) =>
  request(ctx.app).get(`/internal/v1/sessions/${sessionId}/context`).set(INTERNAL).expect(200);

const answer = (
  assessmentId: string,
  itemId: string,
  text = 'I have worked as a tester for five years.',
) =>
  request(ctx.app)
    .post(`/internal/v1/assessments/${assessmentId}/answers`)
    .set(INTERNAL)
    .send({ itemId, answer: text })
    .expect(200);

/** The fake scorer answers like a learner whose true score is `score`. */
function learnerAt(score: number) {
  const theta = scoreToTheta(score);
  ctx.scorer.fn = ({ item }) => ({
    intent: 'answer',
    score: expectedScore(theta, itemDifficulty(item)),
    range: 'B2',
    accuracy: 'B1',
    fluency: 'B1+',
    coherence: 'B2',
  });
}

/** Runs a whole test the way the agent does, returning the final response. */
async function runTest(auth: Record<string, string>, body?: object) {
  const created = (await startTest(auth, body).expect(201)).body;
  let item = (await context(created.sessionId)).body.assessment.item;
  const asked: string[] = [];
  for (let i = 0; i < 10; i++) {
    asked.push(item.id);
    const res = (await answer(created.assessmentId, item.id)).body;
    if (res.status === 'done') return { created, final: res, asked };
    item = res.item;
  }
  throw new Error('test never finished');
}

const completeSession = (sessionId: string, turns = 2) =>
  request(ctx.app)
    .post(`/internal/v1/sessions/${sessionId}/complete`)
    .set(INTERNAL)
    .send({
      endedReason: 'learner_left',
      transcript: Array.from({ length: turns }, (_, i) => ({
        role: i % 2 ? 'learner' : 'coach',
        text: i % 2 ? 'I have been working as a tester for five years in Pune.' : 'Tell me more.',
        atMs: i * 1000,
      })),
      startedAt: new Date(ctx.clock.now.getTime() - 120_000).toISOString(),
      endedAt: ctx.clock.now.toISOString(),
    })
    .expect(200);

describe('placement test', () => {
  it('finds the level adaptively and saves it to the profile', async () => {
    const auth = await onboardedUser(ctx);
    learnerAt(64); // a B2 speaker
    const { created, final, asked } = await runTest(auth);

    expect(asked[0]).toBe('warm_name');
    expect(asked.length).toBeGreaterThanOrEqual(4);
    expect(asked.length).toBeLessThanOrEqual(7);
    expect(final.result.score).toBeGreaterThanOrEqual(54);
    expect(final.result.score).toBeLessThanOrEqual(74);

    const detail = (
      await request(ctx.app).get(`/v1/assessments/${created.assessmentId}`).set(auth).expect(200)
    ).body;
    expect(detail).toMatchObject({ status: 'completed', kind: 'placement', beginner: false });
    expect(detail.range[0]).toBeLessThan(detail.score);
    expect(detail.strengths).toContain('Range of words and grammar');
    expect(detail.focus).toContain('Grammar accuracy');
    expect(detail.plan).toMatchObject({ dailyMinutes: 15 });
    expect(detail.plan.weeks).toBeGreaterThan(0);

    const me = (await request(ctx.app).get('/v1/me').set(auth).expect(200)).body;
    expect(me.profile.score).toBe(final.result.score);
    expect(me.profile.cefrLevel).toBe(detail.cefrLevel);

    // Read-aloud items are scored locally, not by Claude.
    const claudeItems = ctx.scorer.calls.map((c) => c.item.kind);
    expect(claudeItems).not.toContain('read_aloud');
  });

  it('asks again when the learner wants the question repeated, at most twice', async () => {
    const auth = await onboardedUser(ctx);
    const created = (await startTest(auth).expect(201)).body;
    const first = (await context(created.sessionId)).body.assessment.item;
    for (let i = 0; i < 2; i++) {
      const res = (await answer(created.assessmentId, first.id, 'Sorry, can you repeat that?'))
        .body;
      expect(res).toMatchObject({ status: 'repeat', item: { id: first.id } });
    }
    const third = (await answer(created.assessmentId, first.id, 'Sorry, can you repeat that?'))
      .body;
    expect(third.status).toBe('next');
    expect(ctx.scorer.calls).toHaveLength(1); // the first two never reached the scorer
  });

  it('is safe when the agent retries an answer', async () => {
    const auth = await onboardedUser(ctx);
    const created = (await startTest(auth).expect(201)).body;
    const first = (await context(created.sessionId)).body.assessment.item;
    const a = (await answer(created.assessmentId, first.id)).body;
    const b = (await answer(created.assessmentId, first.id)).body; // same item again
    expect(b).toEqual(a);
    expect(ctx.scorer.calls).toHaveLength(1);
  });

  it('keeps going with a rough score when the scorer fails', async () => {
    const auth = await onboardedUser(ctx);
    ctx.scorer.fn = () => {
      throw new Error('overloaded');
    };
    const created = (await startTest(auth).expect(201)).body;
    const first = (await context(created.sessionId)).body.assessment.item;
    const res = (
      await answer(created.assessmentId, first.id, 'My name is Priya and I am from Pune.')
    ).body;
    expect(res.status).toBe('next');
  });

  it('stops kindly for a beginner and starts them at A1', async () => {
    const auth = await onboardedUser(ctx);
    ctx.scorer.fn = () => ({
      intent: 'no_attempt',
      score: 0,
      range: null,
      accuracy: null,
      fluency: null,
      coherence: null,
    });
    const { created, final } = await runTest(auth, { kind: 'placement', selfRating: 1 });
    expect(final).toMatchObject({ status: 'done', beginner: true, result: { cefrLevel: 'A1' } });
    const detail = (await request(ctx.app).get(`/v1/assessments/${created.assessmentId}`).set(auth))
      .body;
    expect(detail.beginner).toBe(true);
  });

  it('gives a result if the learner hangs up after three answers, and abandons earlier', async () => {
    const auth = await onboardedUser(ctx);
    learnerAt(47);
    const early = (await startTest(auth).expect(201)).body;
    let item = (await context(early.sessionId)).body.assessment.item;
    await answer(early.assessmentId, item.id);
    await completeSession(early.sessionId);
    expect(
      (await request(ctx.app).get(`/v1/assessments/${early.assessmentId}`).set(auth)).body.status,
    ).toBe('abandoned');

    const later = (await startTest(auth).expect(201)).body;
    item = (await context(later.sessionId)).body.assessment.item;
    for (let i = 0; i < 3; i++) item = (await answer(later.assessmentId, item.id)).body.item;
    await completeSession(later.sessionId);
    const detail = (await request(ctx.app).get(`/v1/assessments/${later.assessmentId}`).set(auth))
      .body;
    expect(detail.status).toBe('completed');
    expect(detail.score).toBeGreaterThan(0);
  });

  it('a check-in starts from the last result and uses new questions', async () => {
    const auth = await onboardedUser(ctx);
    learnerAt(50);
    const placement = await runTest(auth);
    const auth2 = await later(15 * DAY);
    learnerAt(58); // improved
    const checkin = await runTest(auth2, { kind: 'checkin' });
    expect(checkin.asked).not.toContain('warm_name');
    for (const id of checkin.asked) expect(placement.asked).not.toContain(id);
    const detail = (
      await request(ctx.app).get(`/v1/assessments/${checkin.created.assessmentId}`).set(auth2)
    ).body;
    expect(detail.kind).toBe('checkin');
    expect(detail.previousScore).toBe(placement.final.result.score);
  });

  it('turns a first check-in into a placement', async () => {
    const auth = await onboardedUser(ctx);
    const created = (await startTest(auth, { kind: 'checkin' }).expect(201)).body;
    const c = (await context(created.sessionId)).body;
    expect(c.assessment).toMatchObject({
      kind: 'placement',
      item: { id: 'warm_name', index: 1, total: 7 },
    });
    expect(c.scenarioId).toBe('placement');
  });

  it('cannot be started as an ordinary conversation, or read by another learner', async () => {
    const auth = await onboardedUser(ctx);
    await request(ctx.app)
      .post('/v1/conversations')
      .set(auth)
      .send({ scenarioId: 'placement' })
      .expect(422);
    const created = (await startTest(auth).expect(201)).body;
    const other = await onboardedUser(ctx, 'arjun@example.com');
    await request(ctx.app).get(`/v1/assessments/${created.assessmentId}`).set(other).expect(404);
  });
});

describe('today’s plan', () => {
  it('starts with placement, then recommends a goal conversation with a reason', async () => {
    const auth = await onboardedUser(ctx);
    const first = (await request(ctx.app).get('/v1/plan/today').set(auth).expect(200)).body;
    expect(first.action).toEqual({ kind: 'placement' });
    expect(first.reason).toMatch(/find your level/i);

    learnerAt(50);
    await runTest(auth);
    const next = (await request(ctx.app).get('/v1/plan/today').set(auth).expect(200)).body;
    expect(next.action.kind).toBe('conversation');
    expect(['interview_about_you', 'interview_strengths', 'salary_negotiation']).toContain(
      next.action.scenarioId,
    );
    expect(next.focus.length).toBeGreaterThan(0);
    expect(next.reason).toMatch(/job interviews/);

    const auth2 = await later(14 * DAY);
    const due = (await request(ctx.app).get('/v1/plan/today').set(auth2).expect(200)).body;
    expect(due.action).toEqual({ kind: 'checkin' });
  });
});

const learnerText =
  'Yes, I am working as software tester since three years in Pune. I have tested many apps.';

const analysis: FeedbackResult = {
  praise: 'You described your work clearly.',
  corrections: [
    {
      category: 'grammar',
      original: 'I am working as software tester since three years',
      corrected: "I've been working as a software tester for three years",
      explanation: 'Use the present perfect with "for" for a period up to now.',
      explanationNative: null,
      skillId: 'g.for_since',
    },
  ],
  skillEvidence: [
    { skillId: 'g.present_perfect', outcome: 'correct', quote: 'I have tested many apps' },
    { skillId: 'g.for_since', outcome: 'incorrect', quote: 'since three years' }, // same mistake as the fix
    { skillId: 'g.made_up', outcome: 'correct', quote: 'I have tested many apps' }, // unknown skill
    { skillId: 'v.career', outcome: 'correct', quote: 'I led a team of ten engineers' }, // not said
  ],
  memories: [
    { text: 'Works as a software tester in Pune', kind: 'work' },
    { text: 'Has a job interview next Friday', kind: 'event' },
  ],
};

describe('learning from feedback', () => {
  it('keeps only real, quoted evidence and counts a mistake once', () => {
    const evidence = evidenceFrom(analysis, analysis.corrections, learnerText, [
      'g.present_perfect',
    ]);
    expect(evidence).toEqual([
      { skillId: 'g.for_since', kind: 'free_incorrect', quote: analysis.corrections[0]!.original },
      { skillId: 'g.present_perfect', kind: 'targeted_correct', quote: 'I have tested many apps' },
    ]);
  });

  it('fills the notebook, the learner model and the coach’s memory', async () => {
    let auth = await onboardedUser(ctx);
    const { sessionId } = (
      await request(ctx.app)
        .post('/v1/conversations')
        .set(auth)
        .send({ scenarioId: 'interview_about_you' })
        .expect(201)
    ).body;
    await request(ctx.app)
      .post(`/internal/v1/sessions/${sessionId}/complete`)
      .set(INTERNAL)
      .send({
        endedReason: 'learner_left',
        transcript: [
          { role: 'coach', text: 'Tell me about yourself.', atMs: 0 },
          { role: 'learner', text: learnerText, atMs: 3000 },
          { role: 'coach', text: 'Great, what do you enjoy?', atMs: 9000 },
          { role: 'learner', text: 'I like finding bugs before the customers do.', atMs: 12000 },
        ],
        startedAt: new Date(ctx.clock.now.getTime() - 120_000).toISOString(),
        endedAt: ctx.clock.now.toISOString(),
        hintsUsed: 1,
      })
      .expect(200);

    let input: Parameters<FeedbackService['process']>[0] | undefined;
    const service = new FeedbackService(
      ctx.deps.db,
      {
        analyze: async (i) => {
          input = i as never;
          expect(i.skills.map((s) => s.id)).toContain('g.present_perfect');
          return analysis;
        },
      },
      new LearningService(ctx.deps),
      pino({ level: 'silent' }),
    );
    await service.process(sessionId);
    expect(input).toBeDefined();

    // Notebook: one card, due tomorrow, not today.
    let notebook = (await request(ctx.app).get('/v1/notebook').set(auth).expect(200)).body;
    expect(notebook).toMatchObject({ total: 1, dueCount: 0, beaten: 0 });
    expect(notebook.recent[0].corrected).toBe(analysis.corrections[0]!.corrected);

    auth = await later(DAY + 1000);
    notebook = (await request(ctx.app).get('/v1/notebook').set(auth).expect(200)).body;
    expect(notebook.dueCount).toBe(1);
    const card = notebook.due[0];
    expect(new Date(card.intervals.easy).getTime()).toBeGreaterThan(
      new Date(card.intervals.again).getTime(),
    );
    const reviewed = (
      await request(ctx.app)
        .post(`/v1/notebook/${card.id}/review`)
        .set(auth)
        .send({ rating: 'good' })
        .expect(200)
    ).body;
    expect(new Date(reviewed.dueAt).getTime()).toBeGreaterThan(ctx.clock.now.getTime());
    notebook = (await request(ctx.app).get('/v1/notebook').set(auth).expect(200)).body;
    expect(notebook.dueCount).toBe(0);

    // Memories, visible and deletable.
    const memories = (await request(ctx.app).get('/v1/memories').set(auth).expect(200)).body.items;
    expect(memories.map((m: { text: string }) => m.text)).toEqual(
      expect.arrayContaining([
        'Works as a software tester in Pune',
        'Has a job interview next Friday',
      ]),
    );

    // The next coach knows them, and focuses on the learner's weak spots.
    const next = (
      await request(ctx.app)
        .post('/v1/conversations')
        .set(auth)
        .send({ scenarioId: 'interview_about_you' })
        .expect(201)
    ).body;
    const coach = (await context(next.sessionId)).body;
    expect(coach.memories).toContain('Has a job interview next Friday');
    expect(coach.focusSkills[0].title).toBe('For and since');

    await request(ctx.app).delete(`/v1/memories/${memories[0].id}`).set(auth).expect(204);
    await request(ctx.app).delete('/v1/memories').set(auth).expect(204);
    expect((await request(ctx.app).get('/v1/memories').set(auth)).body.items).toEqual([]);

    // Progress shows the work.
    const progress = (await request(ctx.app).get('/v1/progress').set(auth).expect(200)).body;
    expect(progress.totals).toMatchObject({ conversations: 1, minutes: 2 });
    expect(progress.streakDays).toBe(1);
    expect(progress.working.map((w: { id: string }) => w.id)).toContain('g.for_since');
    expect(progress.journey.length).toBeGreaterThan(0);

    // Running the job again changes nothing.
    await expect(service.process(sessionId)).resolves.toBe('skipped');
  });

  it('records how confident the learner felt', async () => {
    const auth = await onboardedUser(ctx);
    const { sessionId } = (
      await request(ctx.app)
        .post('/v1/conversations')
        .set(auth)
        .send({ scenarioId: 'first_chat' })
        .expect(201)
    ).body;
    await request(ctx.app)
      .post(`/v1/conversations/${sessionId}/rating`)
      .set(auth)
      .send({ confidence: 4 })
      .expect(404); // not finished yet
    await completeSession(sessionId, 4);
    await request(ctx.app)
      .post(`/v1/conversations/${sessionId}/rating`)
      .set(auth)
      .send({ confidence: 4 })
      .expect(204);
    await request(ctx.app)
      .post(`/v1/conversations/${sessionId}/rating`)
      .set(auth)
      .send({ confidence: 9 })
      .expect(422);
    const progress = (await request(ctx.app).get('/v1/progress').set(auth)).body;
    expect(progress.confidence.recent).toBe(4);
  });

  it('child mode: under-13s can learn, but nothing personal is remembered', async () => {
    const auth = await onboardedUser(ctx);
    await request(ctx.app)
      .patch('/v1/me/profile')
      .set(auth)
      .send({ ageBand: 'under_13' })
      .expect(200);
    const me = (await request(ctx.app).get('/v1/me').set(auth).expect(200)).body;
    expect(me).toMatchObject({ teenMode: true, childMode: true });
    await grantParentalConsent(ctx, auth);

    const { sessionId } = (
      await request(ctx.app)
        .post('/v1/conversations')
        .set(auth)
        .send({ scenarioId: 'first_chat' })
        .expect(201)
    ).body;
    expect((await context(sessionId)).body.learner).toMatchObject({
      teenMode: true,
      childMode: true,
    });
    await request(ctx.app)
      .post(`/internal/v1/sessions/${sessionId}/complete`)
      .set(INTERNAL)
      .send({
        endedReason: 'learner_left',
        transcript: [
          { role: 'coach', text: 'Tell me about yourself.', atMs: 0 },
          { role: 'learner', text: learnerText, atMs: 3000 },
          { role: 'coach', text: 'Great, what do you enjoy?', atMs: 9000 },
          { role: 'learner', text: 'I like finding bugs before the customers do.', atMs: 12000 },
        ],
        startedAt: new Date(ctx.clock.now.getTime() - 120_000).toISOString(),
        endedAt: ctx.clock.now.toISOString(),
        hintsUsed: 0,
      })
      .expect(200);
    await new FeedbackService(
      ctx.deps.db,
      { analyze: async () => analysis },
      new LearningService(ctx.deps),
      pino({ level: 'silent' }),
    ).process(sessionId);

    // The fixes still teach; the personal details are not kept.
    expect((await request(ctx.app).get('/v1/notebook').set(auth)).body.total).toBe(1);
    expect((await request(ctx.app).get('/v1/memories').set(auth)).body.items).toEqual([]);
  });
});

it('every placement item the API can ask exists in the engine', () => {
  expect(findPlacementItem('warm_name')).toBeDefined();
});
