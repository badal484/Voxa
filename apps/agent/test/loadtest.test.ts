import { describe, expect, it } from 'vitest';
import { parseWav, percentile, rms, TurnTimer, VoiceActivity } from '../loadtest/metrics.js';

function wav(samples: number[], sampleRate = 16000): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(s, i * 2));
  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0);
  fmt.writeUInt16LE(1, 2);
  fmt.writeUInt32LE(sampleRate, 4);
  fmt.writeUInt32LE(sampleRate * 2, 8);
  fmt.writeUInt16LE(2, 12);
  fmt.writeUInt16LE(16, 14);
  const chunk = (id: string, body: Buffer) => {
    const h = Buffer.alloc(8);
    h.write(id, 0, 'ascii');
    h.writeUInt32LE(body.length, 4);
    return Buffer.concat([h, body]);
  };
  const body = Buffer.concat([Buffer.from('WAVE'), chunk('fmt ', fmt), chunk('data', data)]);
  const riff = Buffer.alloc(8);
  riff.write('RIFF', 0, 'ascii');
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}

describe('voice load test helpers', () => {
  it('reads 16-bit mono WAVs and refuses anything else', () => {
    const w = parseWav(wav([0, 1000, -1000], 24000));
    expect(w.sampleRate).toBe(24000);
    expect([...w.samples]).toEqual([0, 1000, -1000]);
    expect(() => parseWav(Buffer.from('not a wav at all'))).toThrow('Not a WAV');
  });

  it('measures loudness', () => {
    expect(rms(new Int16Array([0, 0]))).toBe(0);
    expect(rms(new Int16Array([16384, -16384]))).toBeCloseTo(0.5);
  });

  it('ends a turn only after a pause, not between words', () => {
    const vad = new VoiceActivity(0.02, 600);
    expect(vad.update(0.1, 0)).toEqual({ event: 'start', at: 0 });
    expect(vad.update(0, 300)).toBeNull(); // a gap between words
    expect(vad.update(0.1, 400)).toBeNull();
    expect(vad.update(0, 900)).toBeNull();
    expect(vad.update(0, 1000)).toEqual({ event: 'stop', at: 400 });
  });

  it('times replies, ignoring the greeting and late starts', () => {
    const t = new TurnTimer(10_000);
    t.coachStarted(100); // greeting: no learner turn yet
    t.learnerStopped(1000);
    t.coachStarted(1900);
    t.learnerStopped(5000);
    t.coachStarted(20_000);
    expect(t.latencies).toEqual([900]);
    expect(percentile([100, 200, 300, 400], 50)).toBe(200);
    expect(percentile([100, 200, 300, 400], 95)).toBe(400);
    expect(percentile([], 95)).toBeNull();
  });
});
