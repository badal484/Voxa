/** Pure helpers for the voice load test (tested in test/loadtest.test.ts). */

export interface Wav {
  sampleRate: number;
  samples: Int16Array;
}

/** Reads a 16-bit PCM mono WAV (the format the test speech is recorded in). */
export function parseWav(buf: Buffer): Wav {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a WAV file');
  }
  let off = 12;
  let sampleRate = 0;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === 'fmt ') {
      const format = buf.readUInt16LE(body);
      const channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      const bits = buf.readUInt16LE(body + 14);
      if (format !== 1 || channels !== 1 || bits !== 16) {
        throw new Error('Use a 16-bit PCM mono WAV (e.g. ffmpeg -ac 1 -ar 16000 -sample_fmt s16)');
      }
    } else if (id === 'data') {
      if (!sampleRate) throw new Error('WAV data before its format');
      const bytes = buf.subarray(body, body + size);
      const samples = new Int16Array(bytes.length >> 1);
      for (let i = 0; i < samples.length; i++) samples[i] = bytes.readInt16LE(i * 2);
      return { sampleRate, samples };
    }
    off = body + size + (size & 1);
  }
  throw new Error('WAV without audio data');
}

/** Loudness of a frame, 0–1. */
export function rms(samples: Int16Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length) / 32768;
}

/**
 * A simple speech detector: speaking starts on a loud frame and stops after `hangMs` of quiet,
 * so the gaps between words don't count as the end of a turn.
 */
export class VoiceActivity {
  private speaking = false;
  private lastLoud = 0;

  constructor(
    private readonly threshold = 0.02,
    private readonly hangMs = 600,
  ) {}

  /** Returns when speech started or stopped at time `t` (ms), else null. */
  update(level: number, t: number): { event: 'start' | 'stop'; at: number } | null {
    if (level >= this.threshold) {
      this.lastLoud = t;
      if (!this.speaking) {
        this.speaking = true;
        return { event: 'start', at: t };
      }
      return null;
    }
    if (this.speaking && t - this.lastLoud >= this.hangMs) {
      this.speaking = false;
      return { event: 'stop', at: this.lastLoud };
    }
    return null;
  }
}

/**
 * Turn latency: from the learner going quiet to the coach starting to speak. A coach start with
 * no learner turn before it (the greeting) or more than `maxMs` later is not a reply.
 */
export class TurnTimer {
  private learnerStoppedAt: number | null = null;
  readonly latencies: number[] = [];
  constructor(private readonly maxMs = 10_000) {}

  learnerStopped(at: number) {
    this.learnerStoppedAt = at;
  }

  coachStarted(at: number) {
    if (this.learnerStoppedAt === null) return;
    const gap = at - this.learnerStoppedAt;
    if (gap >= 0 && gap <= this.maxMs) this.latencies.push(gap);
    this.learnerStoppedAt = null;
  }
}

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i]!;
}
