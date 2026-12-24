import { MIN_STREAK_TO_FREEZE } from '@voxa/shared';
/** The calendar day (YYYY-MM-DD) of an instant in a time zone; UTC if the zone is unknown. */
export function localDay(at: Date, timeZone: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone ?? 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

export const previousDay = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/**
 * Consecutive days with practice, ending today or yesterday (a streak is not lost until a whole
 * day is missed).
 */
export function streakDays(
  practiceTimes: readonly Date[],
  now: Date,
  timeZone: string | null | undefined,
): number {
  const days = new Set(practiceTimes.map((t) => localDay(t, timeZone)));
  let day = localDay(now, timeZone);
  if (!days.has(day)) day = previousDay(day);
  let streak = 0;
  while (days.has(day)) {
    streak++;
    day = previousDay(day);
  }
  return streak;
}

const nextDay = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** Whole days from one YYYY-MM-DD to another. */
export function daysApart(from: string, to: string): number {
  return Math.round(
    (new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86_400_000,
  );
}

/** Practised days in a row up to `day`, where frozen days bridge a gap but don't add to it. */
export function runEndingAt(
  day: string,
  practised: ReadonlySet<string>,
  frozen: ReadonlySet<string>,
) {
  let n = 0;
  while (practised.has(day) || frozen.has(day)) {
    if (practised.has(day)) n++;
    day = previousDay(day);
  }
  return n;
}

/** The streak as the learner sees it: ends today or yesterday; frozen days keep it alive. */
export function streakWithFreezes(
  practised: ReadonlySet<string>,
  frozen: ReadonlySet<string>,
  today: string,
): number {
  const start = practised.has(today) ? today : previousDay(today);
  return runEndingAt(start, practised, frozen);
}

/** Longest streak ever (frozen days bridge, as above). */
export function bestStreak(practised: ReadonlySet<string>, frozen: ReadonlySet<string>): number {
  let best = 0;
  for (const day of [...practised, ...frozen]) {
    // Only count from the newest day of each run (which may be a frozen day).
    const next = nextDay(day);
    if (practised.has(next) || frozen.has(next)) continue;
    best = Math.max(best, runEndingAt(day, practised, frozen));
  }
  return best;
}

/** Streaks shorter than this aren't worth a freeze. */

/**
 * The missed days (newest first) that freezes should cover so the streak survives, or none: the
 * gap must end yesterday, fit in the freezes left, and follow a streak worth keeping.
 */
export function daysToFreeze(
  practised: ReadonlySet<string>,
  frozen: ReadonlySet<string>,
  today: string,
  available: number,
): string[] {
  const gap: string[] = [];
  let day = previousDay(today);
  while (!practised.has(day) && !frozen.has(day)) {
    gap.push(day);
    if (gap.length > available) return [];
    day = previousDay(day);
  }
  if (gap.length === 0) return [];
  return runEndingAt(day, practised, frozen) >= MIN_STREAK_TO_FREEZE ? gap : [];
}
