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

const previousDay = (day: string) => {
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
