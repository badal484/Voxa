/**
 * Voice load test: simulated learners hold real calls with the coach. Each one starts a
 * conversation through the API, joins the LiveKit room, plays recorded speech (with pauses)
 * on a loop and times the coach's replies. Costs real money (LiveKit, Deepgram, Cartesia,
 * Claude) and never runs against production. See docs/LOAD_TESTING.md.
 *
 *   pnpm --filter @voxa/agent loadtest:voice -- --api https://staging-api.example.com \
 *     --users ../api/loadtest-users.json --wav answers.wav --calls 10 --duration 120
 */
import {
  AudioFrame,
  AudioSource,
  AudioStream,
  LocalAudioTrack,
  Room,
  RoomEvent,
  TrackKind,
  TrackPublishOptions,
  TrackSource,
  type RemoteTrack,
} from '@livekit/rtc-node';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseWav, percentile, rms, TurnTimer, VoiceActivity, type Wav } from './metrics.js';

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    api: { type: 'string', default: 'http://localhost:4000' },
    users: { type: 'string', default: '../api/loadtest-users.json' },
    wav: { type: 'string' },
    calls: { type: 'string', default: '10' },
    /** Seconds over which the calls start, so they don't all join in the same second. */
    ramp: { type: 'string', default: '30' },
    /** Seconds each call lasts. */
    duration: { type: 'string', default: '120' },
    scenario: { type: 'string', default: 'first_chat' },
    /** Fail when the p95 reply latency (ms) is over this. */
    p95: { type: 'string', default: '1500' },
  },
});

if (/(^|\.)voxa\.app(\/|:|$)/.test(new URL(values.api).hostname + '/')) {
  throw new Error('Refusing to load-test production. Use staging.');
}
if (!values.wav) throw new Error('--wav is required: recorded answers, 16-bit PCM mono');

const learners = JSON.parse(readFileSync(values.users, 'utf8')) as Array<{ accessToken: string }>;
if (learners.length === 0) throw new Error('No learners in the users file');
const speech = parseWav(readFileSync(values.wav));
const calls = Number(values.calls);
const rampMs = Number(values.ramp) * 1000;
const durationMs = Number(values.duration) * 1000;
const FRAME_MS = 20;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface CallResult {
  ok: boolean;
  error?: string;
  /** Room joined → first coach audio (the greeting). */
  greetingMs: number | null;
  latencies: number[];
}

async function api<T>(path: string, token: string, body?: unknown): Promise<T> {
  const res = await fetch(new URL(path, values.api), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status} ${await res.text()}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Plays the speech on a loop in real time, reporting when the learner stops talking. */
async function speak(source: AudioSource, wav: Wav, until: number, timer: TurnTimer) {
  const per = Math.round((wav.sampleRate * FRAME_MS) / 1000);
  const vad = new VoiceActivity();
  let i = 0;
  let next = Date.now();
  while (Date.now() < until) {
    const chunk = new Int16Array(per);
    for (let k = 0; k < per; k++) chunk[k] = wav.samples[(i + k) % wav.samples.length]!;
    i = (i + per) % wav.samples.length;
    await source.captureFrame(new AudioFrame(chunk, wav.sampleRate, 1, per));
    const e = vad.update(rms(chunk), Date.now());
    if (e?.event === 'stop') timer.learnerStopped(e.at);
    next += FRAME_MS;
    await sleep(Math.max(0, next - Date.now()));
  }
}

/** Watches the coach's audio and records when each reply starts. */
async function listen(track: RemoteTrack, timer: TurnTimer, onFirst: (t: number) => void) {
  const vad = new VoiceActivity();
  let first = true;
  for await (const frame of new AudioStream(track, 16000, 1)) {
    const e = vad.update(rms(frame.data), Date.now());
    if (e?.event !== 'start') continue;
    if (first) onFirst(e.at);
    first = false;
    timer.coachStarted(e.at);
  }
}

async function oneCall(n: number): Promise<CallResult> {
  const token = learners[n % learners.length]!.accessToken;
  const timer = new TurnTimer();
  const room = new Room();
  let sessionId: string | undefined;
  let greetingMs: number | null = null;
  try {
    const conv = await api<{ sessionId: string; livekitUrl: string; token: string }>(
      '/v1/conversations',
      token,
      { scenarioId: values.scenario },
    );
    sessionId = conv.sessionId;
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind !== TrackKind.KIND_AUDIO) return;
      void listen(track, timer, (t) => (greetingMs ??= t - joinedAt)).catch(() => undefined);
    });
    await room.connect(conv.livekitUrl, conv.token, { autoSubscribe: true, dynacast: false });
    const joinedAt = Date.now();
    const source = new AudioSource(speech.sampleRate, 1);
    const track = LocalAudioTrack.createAudioTrack('mic', source);
    const options = new TrackPublishOptions();
    options.source = TrackSource.SOURCE_MICROPHONE;
    await room.localParticipant!.publishTrack(track, options);
    // Let the coach greet before the learner starts talking.
    await sleep(4000);
    await speak(source, speech, joinedAt + durationMs, timer);
    return {
      ok: greetingMs !== null,
      error: greetingMs === null ? 'coach never spoke' : undefined,
      greetingMs,
      latencies: timer.latencies,
    };
  } catch (err) {
    return { ok: false, error: String(err), greetingMs, latencies: timer.latencies };
  } finally {
    await room.disconnect().catch(() => undefined);
    if (sessionId) await api(`/v1/conversations/${sessionId}/end`, token).catch(() => undefined);
  }
}

const started = Date.now();
process.stdout.write(`Starting ${calls} calls over ${values.ramp}s, ${values.duration}s each…\n`);
const results = await Promise.all(
  Array.from({ length: calls }, async (_, n) => {
    await sleep((rampMs / Math.max(1, calls)) * n);
    const r = await oneCall(n);
    if (!r.ok) console.warn(`call ${n}: ${r.error}`);
    return r;
  }),
);

const latencies = results.flatMap((r) => r.latencies);
const greetings = results.flatMap((r) => (r.greetingMs === null ? [] : [r.greetingMs]));
const failed = results.filter((r) => !r.ok).length;
const p95 = percentile(latencies, 95);
const fmt = (v: number | null) => (v === null ? 'n/a' : `${Math.round(v)} ms`);
process.stdout.write(
  [
    `calls: ${calls} (${failed} failed) in ${Math.round((Date.now() - started) / 1000)}s`,
    `replies timed: ${latencies.length}`,
    `reply latency p50 ${fmt(percentile(latencies, 50))}, p95 ${fmt(p95)}, max ${fmt(percentile(latencies, 100))}`,
    `greeting after join p50 ${fmt(percentile(greetings, 50))}, p95 ${fmt(percentile(greetings, 95))}`,
  ].join('\n') + '\n',
);
const bad = failed / calls > 0.02 || p95 === null || p95 > Number(values.p95);
if (bad) console.error(`FAIL: over 2% of calls failed or p95 is over ${values.p95} ms`);
process.exitCode = bad ? 1 : 0;
