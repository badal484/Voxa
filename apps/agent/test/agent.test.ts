import type Anthropic from '@anthropic-ai/sdk';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { SCENARIOS, type AgentContext } from '@voxa/shared';
import { describe, expect, it, vi } from 'vitest';
import { VoxaApi } from '../src/api.js';
import {
  buildReplyParams,
  RECOVERY_LINE,
  REDIRECT_LINE,
  streamReply,
  toClaudeMessages,
  type ReplyOptions,
  type ReplyStream,
} from '../src/claude-reply.js';
import { loadConfig } from '../src/config.js';
import { COACH_RULES, sessionBrief } from '@voxa/coach';
import { endReasonFor, TranscriptRecorder } from '../src/transcript.js';
import {
  AssessmentRunner,
  BEGINNER_CLOSING_LINE,
  CLOSING_LINE,
  latestAnswer,
  openingLine,
} from '../src/assessment.js';
import { parseSuggestions, suggestReplies } from '../src/hints.js';

const context: AgentContext = {
  sessionId: 's1',
  scenarioId: 'interview_about_you',
  maxMinutes: 15,
  learner: {
    displayName: 'Priya',
    nativeLanguage: 'hi',
    goal: 'job_interview',
    jobTitle: 'Software tester',
    cefrLevel: 'B1',
    correctionStyle: 'balanced',
    teenMode: false,
    childMode: false,
    coach: 'maya',
  },
  recentCorrections: [{ original: 'since three years', corrected: 'for three years' }],
  focusSkills: [{ title: 'For and since', tip: 'Ask how long they have done their job.' }],
  memories: ['Has a job interview next Friday'],
  assessment: null,
};
const scenario = SCENARIOS.find((s) => s.id === 'interview_about_you')!;

const opts: ReplyOptions = {
  model: 'claude-haiku-5-5',
  maxTokens: 350,
  effort: 'low',
  thinking: 'off',
  rules: COACH_RULES,
  brief: 'brief',
};

function fakeStream(texts: string[], stopReason: string = 'end_turn', failAfter?: number) {
  const abort = vi.fn();
  const stream: ReplyStream = {
    async *[Symbol.asyncIterator]() {
      for (const [i, text] of texts.entries()) {
        if (failAfter !== undefined && i === failAfter) throw new Error('overloaded');
        await new Promise((r) => setTimeout(r, 1));
        yield {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text },
        } as Anthropic.MessageStreamEvent;
      }
    },
    finalMessage: async () => ({ stop_reason: stopReason }) as Anthropic.Message,
    abort,
  };
  return { stream, abort };
}

async function readAll(s: ReadableStream<string> | WebReadableStream<string>) {
  let out = '';
  for await (const chunk of s as AsyncIterable<string>) out += chunk;
  return out;
}

describe('prompt', () => {
  it('keeps the cached rules free of per-learner details', () => {
    expect(COACH_RULES).not.toContain('Priya');
  });

  it('briefs the coach on the learner, the role and recent mistakes', () => {
    const brief = sessionBrief(context, scenario);
    expect(brief).toContain('Name: Priya');
    expect(brief).toContain('First language: Hindi');
    expect(brief).toContain('Job: Software tester');
    expect(brief).toContain(scenario.coachRole);
    expect(brief).toContain('"since three years" → "for three years"');
    expect(brief).not.toContain('teenager');
  });

  it('protects teenagers', () => {
    const brief = sessionBrief(
      { ...context, learner: { ...context.learner, teenMode: true } },
      scenario,
    );
    expect(brief).toContain('age-appropriate');
  });
});

describe('toClaudeMessages', () => {
  it('drops instructions, starts with the learner and merges same-speaker turns', () => {
    const messages = toClaudeMessages([
      { role: 'system', text: 'rules' },
      { role: 'assistant', text: 'Tell me about yourself.' },
      { role: 'user', text: 'I am tester.' },
      { role: 'user', text: 'In Pune.' },
      { role: 'assistant', text: '  ' },
    ]);
    expect(messages).toEqual([
      { role: 'user', content: '[The learner has joined the call.]' },
      { role: 'assistant', content: 'Tell me about yourself.' },
      { role: 'user', content: 'I am tester.\nIn Pune.' },
    ]);
  });
});

describe('buildReplyParams', () => {
  it('caches the conversation, keeps rules first, and turns thinking off for speed', () => {
    const p = buildReplyParams([{ role: 'user', content: 'hi' }], opts);
    expect(p.cache_control).toEqual({ type: 'ephemeral' });
    expect(p.system).toEqual([
      { type: 'text', text: COACH_RULES },
      { type: 'text', text: 'brief' },
    ]);
    expect(p.thinking).toEqual({ type: 'disabled' });
    expect(p.output_config).toEqual({ effort: 'low' });
    expect('temperature' in p).toBe(false);
  });
});

describe('streamReply', () => {
  it('streams text deltas', async () => {
    const { stream } = fakeStream(['Oh, ', "you've been ", 'testing for three years?']);
    const text = await readAll(streamReply(() => stream, [], opts));
    expect(text).toBe("Oh, you've been testing for three years?");
  });

  it('aborts the request when the learner interrupts', async () => {
    const { stream, abort } = fakeStream(['one ', 'two ', 'three ', 'four']);
    const reader = streamReply(() => stream, [], opts).getReader();
    await reader.read();
    await reader.cancel();
    expect(abort).toHaveBeenCalled();
  });

  it('says a recovery line instead of going silent on an error', async () => {
    const onError = vi.fn();
    const { stream } = fakeStream(['never'], 'end_turn', 0);
    expect(await readAll(streamReply(() => stream, [], opts, onError))).toBe(RECOVERY_LINE);
    expect(onError).toHaveBeenCalledOnce();
  });

  it('keeps partial speech if the error comes mid-reply', async () => {
    const { stream } = fakeStream(['Great answer. ', 'And'], 'end_turn', 1);
    expect(await readAll(streamReply(() => stream, [], opts))).toBe('Great answer. ');
  });

  it('redirects politely when the model declines', async () => {
    const { stream } = fakeStream([], 'refusal');
    expect(await readAll(streamReply(() => stream, [], opts))).toBe(REDIRECT_LINE);
  });
});

describe('transcript', () => {
  it('records learner and coach turns with timings', () => {
    let now = 1_000_000;
    const rec = new TranscriptRecorder(() => now);
    rec.add('assistant', 'Hi! Tell me about yourself.');
    now += 4000;
    rec.add('user', ' I am tester. ');
    rec.add('system', 'ignored');
    rec.add('user', '   ');
    now += 2000;
    rec.add('assistant', 'Nice, what do you', true);
    expect(rec.toJSON()).toEqual([
      { role: 'coach', text: 'Hi! Tell me about yourself.', atMs: 0 },
      { role: 'learner', text: 'I am tester.', atMs: 4000 },
      { role: 'coach', text: 'Nice, what do you', atMs: 6000, interrupted: true },
    ]);
    expect(rec.learnerTurns).toBe(1);
  });

  it('maps close reasons', () => {
    const none = { timeLimit: false, idle: false, error: false };
    expect(endReasonFor('participant_disconnected', none)).toBe('learner_left');
    expect(endReasonFor('job_shutdown', { ...none, timeLimit: true })).toBe('time_limit');
    expect(endReasonFor('job_shutdown', { ...none, idle: true })).toBe('idle');
    expect(endReasonFor('error', none)).toBe('agent_error');
    expect(endReasonFor('user_initiated', none)).toBe('learner_ended');
  });
});

describe('VoxaApi', () => {
  it('retries saving the transcript', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return calls < 3
        ? new Response('busy', { status: 503 })
        : new Response('{"queued":true}', { status: 200 });
    }) as typeof fetch;
    vi.useFakeTimers();
    const api = new VoxaApi('http://api.test', 'k'.repeat(32), fetchImpl);
    const done = api.complete('s1', {
      endedReason: 'learner_left',
      transcript: [],
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
    });
    await vi.runAllTimersAsync();
    await done;
    vi.useRealTimers();
    expect(calls).toBe(3);
  });

  it('validates the context it receives', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ sessionId: 's1' }), { status: 200 })) as typeof fetch;
    await expect(
      new VoxaApi('http://api.test', 'k'.repeat(32), fetchImpl).context('s1'),
    ).rejects.toThrow();
  });
});

describe('config', () => {
  it('defaults to the fast live model and needs the internal key', () => {
    expect(() => loadConfig({})).toThrow(/AGENT_INTERNAL_API_KEY/);
    const c = loadConfig({ AGENT_INTERNAL_API_KEY: 'x'.repeat(32) });
    expect(c).toMatchObject({
      LIVE_MODEL: 'claude-haiku-5-5',
      LIVE_EFFORT: 'low',
      LIVE_THINKING: 'off',
    });
  });
});

describe('session brief (learning engine)', () => {
  it('includes memories and focus skills without naming them as grammar', () => {
    const brief = sessionBrief(context, scenario);
    expect(brief).toContain('- Has a job interview next Friday');
    expect(brief).toContain('- For and since: Ask how long they have done their job.');
    expect(brief).toMatch(/never name them/);
  });
});

const item = (id: string, index = 1) => ({
  id,
  kind: 'answer',
  prompt: `Question ${id}?`,
  display: null,
  index,
  total: 7,
});

async function speak(stream: AsyncIterable<string>) {
  let out = '';
  for await (const chunk of stream) out += chunk;
  return out;
}

describe('assessment', () => {
  const assessment = { id: 'a1', kind: 'placement' as const, item: item('warm_name') };

  it('opens warmly and asks the first question', () => {
    expect(openingLine(assessment, 'Priya')).toMatch(
      /^Hi Priya! I'm Maya.*no wrong answers.*Question warm_name\?$/,
    );
    expect(openingLine({ ...assessment, kind: 'checkin' }, null)).toMatch(
      /^Welcome back! .*check-in/,
    );
  });

  it('takes everything said since the coach last spoke as the answer', () => {
    expect(
      latestAnswer([
        { role: 'assistant', text: 'Question?' },
        { role: 'user', text: 'My name is' },
        { role: 'user', text: 'Priya, from Pune.' },
      ]),
    ).toBe('My name is Priya, from Pune.');
    expect(latestAnswer([{ role: 'assistant', text: 'Hi' }])).toBe('');
  });

  it('acknowledges, submits and asks the next question; ends with a goodbye', async () => {
    const submitted: string[] = [];
    const shown: Array<string | null> = [];
    let done: boolean | null = null;
    const responses = [
      { status: 'next' as const, item: item('a2_day', 2), result: null, beginner: false },
      { status: 'repeat' as const, item: item('a2_day', 2), result: null, beginner: false },
      {
        status: 'done' as const,
        item: null,
        result: { score: 47, cefrLevel: 'B1' as const },
        beginner: false,
      },
    ];
    const runner = new AssessmentRunner(assessment, {
      submit: async (itemId, answer) => {
        submitted.push(`${itemId}:${answer}`);
        return responses.shift()!;
      },
      onItem: (i) => shown.push(i?.id ?? null),
      onDone: (b) => (done = b),
      onError: () => {},
    });
    const h = (text: string) => [
      { role: 'assistant', text: 'Q' },
      { role: 'user', text },
    ];

    expect(await speak(runner.reply(h('Priya from Pune')))).toMatch(
      /^Thank you\. Next one\. Question a2_day\?$/,
    );
    expect(await speak(runner.reply(h('Sorry?')))).toMatch(/Of course\. Question a2_day\?$/);
    expect(await speak(runner.reply(h('I wake up at seven')))).toContain(CLOSING_LINE);
    expect(submitted).toEqual([
      'warm_name:Priya from Pune',
      'a2_day:Sorry?',
      'a2_day:I wake up at seven',
    ]);
    expect(shown).toEqual(['a2_day', 'a2_day', null]);
    expect(done).toBe(false);
    expect(runner.current).toBeNull();
    expect(await speak(runner.reply(h('Hello?')))).toBe(''); // finished: stays quiet
  });

  it('is gentle with beginners and keeps the question if the API fails', async () => {
    const failing = new AssessmentRunner(assessment, {
      submit: async () => Promise.reject(new Error('down')),
      onItem: () => {},
      onDone: () => {},
      onError: () => {},
    });
    expect(await speak(failing.reply([{ role: 'user', text: 'hello' }]))).toMatch(
      /Sorry, I missed that\. Question warm_name\?$/,
    );

    const beginner = new AssessmentRunner(assessment, {
      submit: async () => ({
        status: 'done',
        item: null,
        result: { score: 10, cefrLevel: 'A1' },
        beginner: true,
      }),
      onItem: () => {},
      onDone: () => {},
      onError: () => {},
    });
    expect(await speak(beginner.reply([{ role: 'user', text: 'no' }]))).toContain(
      BEGINNER_CLOSING_LINE,
    );
  });

  it('ignores a second turn while the first is being scored', async () => {
    let release!: () => void;
    const runner = new AssessmentRunner(assessment, {
      submit: () =>
        new Promise((r) => {
          release = () =>
            r({ status: 'next', item: item('a2_day', 2), result: null, beginner: false });
        }),
      onItem: () => {},
      onDone: () => {},
      onError: () => {},
    });
    const first = speak(runner.reply([{ role: 'user', text: 'one' }]));
    expect(await speak(runner.reply([{ role: 'user', text: 'two' }]))).toBe('');
    release();
    expect(await first).toContain('Question a2_day?');
  });
});

describe('hints', () => {
  it('cleans up suggestion lines', () => {
    expect(
      parseSuggestions(
        '1. I have worked there for five years.\n- "What about you?"\n\n• I test mobile apps.\nextra line',
      ),
    ).toEqual(['I have worked there for five years.', 'What about you?', 'I test mobile apps.']);
  });

  it('asks Claude for replies to the coach’s last message', async () => {
    let params: Parameters<Parameters<typeof suggestReplies>[0]>[0] | undefined;
    const suggestions = await suggestReplies(
      async (p) => {
        params = p;
        return {
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: 'I am a tester.\nI test apps.\nAnd you?' }],
        } as unknown as Anthropic.Message;
      },
      [
        { role: 'user', content: '[The learner has joined the call.]' },
        { role: 'assistant', content: 'What do you do?' },
      ],
      { model: 'claude-haiku-5-5', effort: 'low', thinking: 'off', brief: 'Scenario: interview.' },
    );
    expect(suggestions).toEqual(['I am a tester.', 'I test apps.', 'And you?']);
    expect(params?.messages.at(-1)).toMatchObject({ role: 'user' });
    expect(String(params?.messages.at(-1)?.content)).toContain('Help me answer');
    expect(params?.thinking).toEqual({ type: 'disabled' });
  });
});
