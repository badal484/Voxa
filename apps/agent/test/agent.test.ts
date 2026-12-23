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
import { COACH_RULES, sessionBrief } from '../src/prompt.js';
import { endReasonFor, TranscriptRecorder } from '../src/transcript.js';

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
  },
  recentCorrections: [{ original: 'since three years', corrected: 'for three years' }],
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
