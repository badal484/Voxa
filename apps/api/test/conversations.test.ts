import { decodeJwt } from 'jose';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FeedbackAnalyzer, FeedbackResult } from '../src/modules/feedback/analyzer.js';
import { FeedbackService, sanitiseCorrections } from '../src/modules/feedback/feedback.service.js';
import { LearningService } from '../src/modules/learning/learning.service.js';
import { createTestContext, signIn, type TestContext } from './helpers.js';

const INTERNAL = { Authorization: 'Bearer test-internal-key-that-is-long-enough-123456' };

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(async () => ctx.reset());
afterAll(async () => ctx.close());

async function onboardedUser(email = 'priya@example.com') {
  const { accessToken } = await signIn(ctx, email);
  const auth = { Authorization: `Bearer ${accessToken}` };
  await request(ctx.app)
    .patch('/v1/me/profile')
    .set(auth)
    .send({
      displayName: 'Priya',
      nativeLanguage: 'hi',
      ageBand: '25_34',
      goal: 'job_interview',
      jobTitle: 'Software tester',
      dailyMinutes: 15,
      completeOnboarding: true,
    })
    .expect(200);
  return auth;
}

const start = (auth: Record<string, string>, scenarioId = 'interview_about_you') =>
  request(ctx.app).post('/v1/conversations').set(auth).send({ scenarioId });

const transcript = [
  { role: 'coach', text: 'Could you tell me a little about yourself?', atMs: 500 },
  {
    role: 'learner',
    text: 'Yes, I am working as software tester since three years in Pune.',
    atMs: 4000,
  },
  { role: 'coach', text: 'What do you enjoy about testing?', atMs: 9000 },
  {
    role: 'learner',
    text: 'I like to find the bugs before customer is finding them.',
    atMs: 12000,
  },
];

function completeBody(turns = transcript) {
  const startedAt = new Date(Date.now() - 120_000).toISOString();
  return {
    endedReason: 'learner_left',
    transcript: turns,
    startedAt,
    endedAt: new Date().toISOString(),
  };
}

describe('POST /v1/conversations', () => {
  it('needs a finished profile', async () => {
    const { accessToken } = await signIn(ctx);
    const res = await start({ Authorization: `Bearer ${accessToken}` }).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects unknown scenarios', async () => {
    const auth = await onboardedUser();
    await start(auth, 'moon_landing').expect(422);
  });

  it('returns a room token that dispatches the coach with the session id', async () => {
    const auth = await onboardedUser();
    const res = await start(auth).expect(201);
    // Free plan: the call lasts at most the 5 minutes a day it includes.
    expect(res.body).toMatchObject({ livekitUrl: 'wss://livekit.test', maxMinutes: 5 });

    const claims = decodeJwt(res.body.token) as {
      video: unknown;
      exp: number;
      nbf: number;
      roomConfig: { agents: { agentName: string; metadata: string }[] };
    };
    expect(claims.video).toMatchObject({
      room: `conv_${res.body.sessionId}`,
      roomJoin: true,
      canPublish: true,
    });
    expect(claims.roomConfig.agents[0]?.agentName).toBe('voxa-coach');
    expect(JSON.parse(claims.roomConfig.agents[0]?.metadata ?? '')).toEqual({
      sessionId: res.body.sessionId,
    });
    expect(claims.exp - claims.nbf).toBe(600);
  });

  it('abandons an earlier session that never started', async () => {
    const auth = await onboardedUser();
    const first = (await start(auth).expect(201)).body.sessionId;
    await start(auth).expect(201);
    const ctxRes = await request(ctx.app)
      .get(`/internal/v1/sessions/${first}/context`)
      .set(INTERNAL)
      .expect(409);
    expect(ctxRes.body.error.code).toBe('CONFLICT');
  });

  it('enforces the daily limit', async () => {
    const limited = await createTestContext({ CONVERSATIONS_PER_DAY: '2' });
    const original = ctx;
    ctx = limited;
    try {
      const auth = await onboardedUser();
      await start(auth).expect(201);
      await start(auth).expect(201);
      const res = await start(auth).expect(429);
      expect(res.body.error.code).toBe('RATE_LIMITED');
    } finally {
      ctx = original;
    }
  });
});

describe('internal agent routes', () => {
  it('require the internal key', async () => {
    const auth = await onboardedUser();
    const { sessionId } = (await start(auth).expect(201)).body;
    await request(ctx.app).get(`/internal/v1/sessions/${sessionId}/context`).expect(401);
    await request(ctx.app)
      .get(`/internal/v1/sessions/${sessionId}/context`)
      .set({ Authorization: 'Bearer wrong-key' })
      .expect(401);
  });

  it('give the coach the learner context and mark the session active', async () => {
    const auth = await onboardedUser();
    const { sessionId } = (await start(auth).expect(201)).body;
    const res = await request(ctx.app)
      .get(`/internal/v1/sessions/${sessionId}/context`)
      .set(INTERNAL)
      .expect(200);
    expect(res.body).toMatchObject({
      sessionId,
      scenarioId: 'interview_about_you',
      learner: {
        displayName: 'Priya',
        nativeLanguage: 'hi',
        jobTitle: 'Software tester',
        teenMode: false,
        childMode: false,
      },
      recentCorrections: [],
    });
    const list = await request(ctx.app).get('/v1/conversations').set(auth).expect(200);
    expect(list.body.items[0]).toMatchObject({ id: sessionId, status: 'active' });
  });

  it('save the transcript once and queue feedback once', async () => {
    const auth = await onboardedUser();
    const { sessionId } = (await start(auth).expect(201)).body;
    await request(ctx.app)
      .get(`/internal/v1/sessions/${sessionId}/context`)
      .set(INTERNAL)
      .expect(200);

    const done = await request(ctx.app)
      .post(`/internal/v1/sessions/${sessionId}/complete`)
      .set(INTERNAL)
      .send(completeBody())
      .expect(200);
    expect(done.body).toEqual({ queued: true });

    const again = await request(ctx.app)
      .post(`/internal/v1/sessions/${sessionId}/complete`)
      .set(INTERNAL)
      .send(completeBody())
      .expect(200);
    expect(again.body).toEqual({ queued: false });
    expect(ctx.feedbackJobs).toEqual([sessionId]);

    const detail = await request(ctx.app)
      .get(`/v1/conversations/${sessionId}`)
      .set(auth)
      .expect(200);
    expect(detail.body).toMatchObject({
      status: 'completed',
      feedbackStatus: 'pending',
      corrections: [],
    });
    expect(detail.body.transcript).toHaveLength(4);
    expect(detail.body.stats).toMatchObject({ learnerTurns: 2, learnerWords: 23 });
  });

  it('skip feedback when the learner barely spoke', async () => {
    const auth = await onboardedUser();
    const { sessionId } = (await start(auth).expect(201)).body;
    await request(ctx.app)
      .post(`/internal/v1/sessions/${sessionId}/complete`)
      .set(INTERNAL)
      .send(completeBody([{ role: 'learner', text: 'Hello?', atMs: 100 }]))
      .expect(200);
    expect(ctx.feedbackJobs).toEqual([]);
    const detail = await request(ctx.app)
      .get(`/v1/conversations/${sessionId}`)
      .set(auth)
      .expect(200);
    expect(detail.body.feedbackStatus).toBe('skipped');
  });

  it("hide other learners' conversations", async () => {
    const auth = await onboardedUser();
    const { sessionId } = (await start(auth).expect(201)).body;
    const other = await onboardedUser('arjun@example.com');
    await request(ctx.app).get(`/v1/conversations/${sessionId}`).set(other).expect(404);
  });
});

describe('feedback', () => {
  const result: FeedbackResult = {
    praise: 'You explained your job clearly and gave a real example.',
    corrections: [
      {
        category: 'grammar',
        original: 'I am working as software tester since three years',
        corrected: "I've been working as a software tester for three years",
        explanation:
          'Use the present perfect with "for" for something that started in the past and continues.',
        explanationNative:
          'जो काम अतीत में शुरू हुआ और अभी भी चल रहा है, उसके लिए "I have been ... for" का प्रयोग करें।',
        skillId: 'g.present_perfect',
      },
      {
        category: 'grammar',
        original: 'before customer is finding them',
        corrected: 'before customers find them',
        explanation: 'After "before", use the simple present for a future event.',
        explanationNative: null,
        skillId: null,
      },
      {
        category: 'vocabulary',
        original: 'I deployed rockets',
        corrected: 'I launched rockets',
        explanation: 'x',
        explanationNative: null,
        skillId: null,
      },
      {
        category: 'grammar',
        original: 'Yes',
        corrected: 'Yes',
        explanation: 'same',
        explanationNative: null,
        skillId: null,
      },
    ],
    skillEvidence: [],
    memories: [],
  };

  it('keeps real, quoted fixes only', () => {
    const fixes = sanitiseCorrections(
      result,
      transcript
        .filter((t) => t.role === 'learner')
        .map((t) => t.text)
        .join(' '),
    );
    expect(fixes.map((f) => f.corrected)).toEqual([
      "I've been working as a software tester for three years",
      'before customers find them',
    ]);
  });

  it('stores corrections for the learner and is safe to run twice', async () => {
    const auth = await onboardedUser();
    const { sessionId } = (await start(auth).expect(201)).body;
    await request(ctx.app)
      .post(`/internal/v1/sessions/${sessionId}/complete`)
      .set(INTERNAL)
      .send(completeBody())
      .expect(200);

    let calls = 0;
    const analyzer: FeedbackAnalyzer = {
      analyze: async (input) => {
        calls++;
        expect(input.learner.nativeLanguageName).toBe('Hindi');
        expect(input.transcript).toHaveLength(4);
        return result;
      },
    };
    const service = new FeedbackService(
      ctx.deps.db,
      analyzer,
      new LearningService(ctx.deps),
      pino({ level: 'silent' }),
    );
    await expect(service.process(sessionId)).resolves.toBe('ready');
    await expect(service.process(sessionId)).resolves.toBe('skipped');
    expect(calls).toBe(1);

    const detail = await request(ctx.app)
      .get(`/v1/conversations/${sessionId}`)
      .set(auth)
      .expect(200);
    expect(detail.body.feedbackStatus).toBe('ready');
    expect(detail.body.praise).toBe(result.praise);
    expect(detail.body.corrections).toHaveLength(2);
    expect(detail.body.corrections[0]).toMatchObject({ position: 1, category: 'grammar' });
    expect(detail.body.corrections[0].explanationNative).toContain('I have been');

    // The next session's coach can recycle these mistakes.
    const next = (await start(auth).expect(201)).body.sessionId;
    const nextCtx = await request(ctx.app)
      .get(`/internal/v1/sessions/${next}/context`)
      .set(INTERNAL)
      .expect(200);
    expect(nextCtx.body.recentCorrections).toHaveLength(2);
  });

  it('marks feedback failed after the last retry', async () => {
    const auth = await onboardedUser();
    const { sessionId } = (await start(auth).expect(201)).body;
    await request(ctx.app)
      .post(`/internal/v1/sessions/${sessionId}/complete`)
      .set(INTERNAL)
      .send(completeBody())
      .expect(200);
    const service = new FeedbackService(
      ctx.deps.db,
      { analyze: async () => Promise.reject(new Error('overloaded')) },
      new LearningService(ctx.deps),
      pino({ level: 'silent' }),
    );
    await expect(service.process(sessionId)).rejects.toThrow('overloaded');
    await service.markFailed(sessionId);
    const detail = await request(ctx.app)
      .get(`/v1/conversations/${sessionId}`)
      .set(auth)
      .expect(200);
    expect(detail.body.feedbackStatus).toBe('failed');
  });
});
