/** Streak lengths worth a celebration. */
export const STREAK_MILESTONES = [7, 30, 100, 365] as const;

export function milestoneFor(days: number): number | null {
  return (STREAK_MILESTONES as readonly number[]).includes(days) ? days : null;
}
