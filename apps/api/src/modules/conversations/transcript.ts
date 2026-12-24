import type { SessionStats, StoredTurn } from '../../db/schema.js';

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Speaking stats shown after a session and used to decide whether feedback is worth generating. */
export function transcriptStats(turns: StoredTurn[], durationSeconds: number | null): SessionStats {
  const learner = turns.filter((t) => t.role === 'learner' && t.text.trim());
  const learnerWords = learner.reduce((sum, t) => sum + words(t.text), 0);
  const allWords = turns.reduce((sum, t) => sum + words(t.text), 0);
  const minutes = durationSeconds ? durationSeconds / 60 : 0;
  return {
    learnerTurns: learner.length,
    learnerWords,
    wordsPerMinute: minutes >= 0.5 ? Math.round(learnerWords / minutes) : null,
    talkShare: allWords > 0 ? Math.round((learnerWords / allWords) * 100) : null,
  };
}

/** Too little speech to find useful mistakes: skip the (paid) analysis. */
export function hasEnoughSpeech(stats: SessionStats): boolean {
  return stats.learnerTurns >= 2 && stats.learnerWords >= 15;
}

/** Drops empty turns and trims text so the stored transcript is clean. */
export function cleanTranscript(turns: StoredTurn[]): StoredTurn[] {
  return turns
    .map((t) => ({ ...t, text: t.text.trim() }))
    .filter((t) => t.text.length > 0)
    .sort((a, b) => a.atMs - b.atMs);
}
