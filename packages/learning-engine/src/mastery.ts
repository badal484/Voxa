import type { CefrLevel } from '@voxa/shared';
import { cefrIndex } from './skills.js';

/**
 * Mastery tracking: how sure we are that the learner can use each skill, from what they said.
 * Correct use in free conversation is the strongest proof; drills count little. See
 * LEARNING_ENGINE.md §4.
 */
export const EVIDENCE_KINDS = [
  'free_correct',
  'targeted_correct',
  'drill_correct',
  'free_incorrect',
  'avoided',
  'hint',
  'self_corrected',
] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export const EVIDENCE_WEIGHTS: Record<EvidenceKind, number> = {
  free_correct: 0.15,
  targeted_correct: 0.1,
  drill_correct: 0.04,
  free_incorrect: -0.12,
  avoided: -0.04,
  hint: -0.03,
  self_corrected: 0.06,
};

export interface SkillState {
  mastery: number;
  evidenceCount: number;
  /** Distinct days (YYYY-MM-DD) with correct use in free speech; the last few are kept. */
  correctDays: string[];
  lastEvidenceAt: string | null;
  lastIncorrectAt: string | null;
  masteredAt: string | null;
}

export const MASTERY_THRESHOLD = 0.85;
export const MASTERY_DAYS = 3;
/** Below this a mastered skill goes back into active practice. */
const RELAPSE_THRESHOLD = 0.6;

/** Starting belief before any evidence, from the learner's overall level. */
export function priorMastery(skillLevel: CefrLevel, learnerLevel: CefrLevel | null): number {
  if (!learnerLevel) return 0.3;
  const gap = cefrIndex(learnerLevel) - cefrIndex(skillLevel);
  if (gap >= 2) return 0.75;
  if (gap === 1) return 0.6;
  if (gap === 0) return 0.4;
  if (gap === -1) return 0.2;
  return 0.1;
}

export function initialState(skillLevel: CefrLevel, learnerLevel: CefrLevel | null): SkillState {
  return {
    mastery: priorMastery(skillLevel, learnerLevel),
    evidenceCount: 0,
    correctDays: [],
    lastEvidenceAt: null,
    lastIncorrectAt: null,
    masteredAt: null,
  };
}

/** Applies one piece of evidence. Early evidence moves mastery more (wider uncertainty). */
export function applyEvidence(state: SkillState, kind: EvidenceKind, at: Date): SkillState {
  const weight = EVIDENCE_WEIGHTS[kind];
  const scale = 1 + 1 / (1 + state.evidenceCount);
  const step = Math.min(0.6, Math.abs(weight) * scale);
  const mastery =
    weight >= 0 ? state.mastery + step * (1 - state.mastery) : state.mastery - step * state.mastery;

  const iso = at.toISOString();
  const day = iso.slice(0, 10);
  let correctDays = state.correctDays;
  if (kind === 'free_correct' && !correctDays.includes(day)) {
    correctDays = [...correctDays, day].slice(-MASTERY_DAYS);
  }

  const next: SkillState = {
    mastery: Math.min(0.99, Math.max(0.01, mastery)),
    evidenceCount: state.evidenceCount + 1,
    correctDays,
    lastEvidenceAt: iso,
    lastIncorrectAt: kind === 'free_incorrect' ? iso : state.lastIncorrectAt,
    masteredAt: state.masteredAt,
  };
  if (!next.masteredAt && isMastered(next)) next.masteredAt = iso;
  else if (next.masteredAt && next.mastery < RELAPSE_THRESHOLD) next.masteredAt = null;
  return next;
}

/** Mastered: high mastery and correct, unprompted use on several different days. */
export function isMastered(state: SkillState): boolean {
  return state.mastery > MASTERY_THRESHOLD && state.correctDays.length >= MASTERY_DAYS;
}

/** A recent mistake the learner keeps making (incorrect use in the last two weeks). */
export function isRecurringError(state: SkillState, now: Date): boolean {
  if (!state.lastIncorrectAt) return false;
  return now.getTime() - new Date(state.lastIncorrectAt).getTime() < 14 * 86_400_000;
}
