import { describe, expect, it } from 'vitest';
import { pointsToLevel, scoreToCefr } from '../src/cefr.js';
import { updateProfileBodySchema, verifyOtpBodySchema } from '../src/index.js';

describe('scoreToCefr', () => {
  it.each([
    [0, 'A1'],
    [27, 'A1'],
    [28, 'A2'],
    [48, 'B1'],
    [52, 'B1+'],
    [60, 'B2'],
    [100, 'C2'],
  ])('maps %i to %s', (score, level) => {
    expect(scoreToCefr(score)).toBe(level);
  });

  it('clamps out-of-range scores', () => {
    expect(scoreToCefr(-5)).toBe('A1');
    expect(scoreToCefr(140)).toBe('C2');
  });

  it('rejects NaN', () => {
    expect(() => scoreToCefr(Number.NaN)).toThrow(RangeError);
  });
});

describe('pointsToLevel', () => {
  it('counts points to the target band', () => {
    expect(pointsToLevel(52, 'B2')).toBe(8);
    expect(pointsToLevel(70, 'B2')).toBe(0);
  });
});

describe('contracts', () => {
  it('normalises email and requires 6 digits', () => {
    const ok = verifyOtpBodySchema.parse({ email: '  Priya@Example.COM ', code: '048213' });
    expect(ok.email).toBe('priya@example.com');
    expect(verifyOtpBodySchema.safeParse({ email: 'a@b.co', code: '12345' }).success).toBe(false);
  });

  it('refuses client-set score and empty updates', () => {
    expect(updateProfileBodySchema.safeParse({ score: 90 }).success).toBe(false);
    expect(updateProfileBodySchema.safeParse({}).success).toBe(false);
    expect(
      updateProfileBodySchema.safeParse({ dailyMinutes: 15, goal: 'job_interview' }).success,
    ).toBe(true);
    expect(updateProfileBodySchema.safeParse({ dailyMinutes: 12 }).success).toBe(false);
  });
});
