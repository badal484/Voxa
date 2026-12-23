import type { TranscriptTurn } from '@voxa/shared';

/** Collects what was said, with timings relative to the session start. */
export class TranscriptRecorder {
  private readonly turns: TranscriptTurn[] = [];
  readonly startedAt: Date;

  constructor(private readonly now: () => number = Date.now) {
    this.startedAt = new Date(now());
  }

  add(role: string, text: string | undefined, interrupted = false, at = this.now()): void {
    if (role !== 'user' && role !== 'assistant') return;
    const clean = text?.trim();
    if (!clean) return;
    this.turns.push({
      role: role === 'user' ? 'learner' : 'coach',
      text: clean.slice(0, 4000),
      atMs: Math.max(0, at - this.startedAt.getTime()),
      ...(interrupted ? { interrupted: true } : {}),
    });
  }

  get learnerTurns(): number {
    return this.turns.filter((t) => t.role === 'learner').length;
  }

  toJSON(): TranscriptTurn[] {
    return [...this.turns].sort((a, b) => a.atMs - b.atMs).slice(-500);
  }
}

export type EndReason = 'learner_left' | 'time_limit' | 'learner_ended' | 'agent_error' | 'idle';

/** Maps why the voice session closed to the reason stored with the session. */
export function endReasonFor(
  closeReason: string,
  flags: { timeLimit: boolean; idle: boolean; error: boolean },
): EndReason {
  if (flags.timeLimit) return 'time_limit';
  if (flags.idle) return 'idle';
  if (flags.error || closeReason === 'error') return 'agent_error';
  if (closeReason === 'participant_disconnected') return 'learner_left';
  return 'learner_ended';
}
