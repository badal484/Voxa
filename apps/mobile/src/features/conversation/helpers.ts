import {
  ASSESSMENT_ATTRIBUTE,
  assessmentItemViewSchema,
  hintResponseSchema,
  type AssessmentItemView,
  type ConversationDetail,
} from '@voxa/shared';
import type { OrbMode } from '../../components/VoiceOrb';

/** Agent states reported by LiveKit Agents, mapped to how the orb looks. */
export function orbModeFor(state: string): OrbMode {
  if (state === 'speaking' || state === 'thinking' || state === 'listening') return state;
  return 'idle';
}

/** True once the coach is really in the call (not just connecting). */
export function coachIsPresent(state: string): boolean {
  return state === 'listening' || state === 'thinking' || state === 'speaking';
}

interface Transcription {
  text: string;
  participantInfo: { identity: string };
}

/** The most recent line from the coach and from the learner, for live captions. */
export function latestCaptions(
  items: readonly Transcription[],
  coachIdentity: string | undefined,
): { coach?: string; learner?: string } {
  let coach: string | undefined;
  let learner: string | undefined;
  for (let i = items.length - 1; i >= 0 && (!coach || !learner); i--) {
    const t = items[i]!;
    const text = t.text.trim();
    if (!text) continue;
    if (coachIdentity && t.participantInfo.identity === coachIdentity) coach ??= text;
    else learner ??= text;
  }
  return { coach, learner };
}

/** 125 → "2:05" */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Feedback is final: stop polling. */
export function isFeedbackSettled(d: ConversationDetail | undefined): boolean {
  if (!d) return false;
  if (d.status === 'created' || d.status === 'active') return false; // the coach is still saving
  return d.feedbackStatus !== 'pending' && d.feedbackStatus !== 'processing';
}

/** The test question the coach published as a participant attribute (null when none). */
export function assessmentItemFrom(
  attributes: Record<string, string> | undefined,
): AssessmentItemView | null {
  const raw = attributes?.[ASSESSMENT_ATTRIBUTE];
  if (!raw) return null;
  try {
    const parsed = assessmentItemViewSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Suggestions from the coach's hint RPC; anything malformed means "no ideas". */
export function hintSuggestions(payload: string): string[] {
  try {
    const parsed = hintResponseSchema.safeParse(JSON.parse(payload));
    return parsed.success ? parsed.data.suggestions : [];
  } catch {
    return [];
  }
}

/** Whether an assessment result is final (the screen stops polling). */
export function isAssessmentSettled(a: { status: string } | undefined): boolean {
  return !!a && a.status !== 'active';
}
