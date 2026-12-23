import { z } from 'zod';

export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B1+', 'B2', 'B2+', 'C1', 'C2'] as const;
export const cefrLevelSchema = z.enum(CEFR_LEVELS);
export type CefrLevel = z.infer<typeof cefrLevelSchema>;

/**
 * Voxa speaking score (0–100) to CEFR band.
 * Lower bounds are inclusive. Calibrated against the placement test (see LEARNING_ENGINE.md §3).
 */
const BANDS: ReadonlyArray<readonly [number, CefrLevel]> = [
  [90, 'C2'],
  [78, 'C1'],
  [68, 'B2+'],
  [60, 'B2'],
  [52, 'B1+'],
  [42, 'B1'],
  [28, 'A2'],
  [0, 'A1'],
];

export function scoreToCefr(score: number): CefrLevel {
  if (!Number.isFinite(score)) throw new RangeError('score must be a finite number');
  const clamped = Math.min(100, Math.max(0, score));
  for (const [min, level] of BANDS) if (clamped >= min) return level;
  return 'A1';
}

/** Points still needed to reach the start of a target level (0 if already there). */
export function pointsToLevel(score: number, target: CefrLevel): number {
  const band = BANDS.find(([, level]) => level === target);
  if (!band) throw new RangeError(`unknown level ${target}`);
  return Math.max(0, band[0] - score);
}
