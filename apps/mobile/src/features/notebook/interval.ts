/** "in 10 min", "tomorrow", "in 4 days", "in 2 months": when a card comes back. */
export function formatInterval(iso: string, now: number = Date.now()): string {
  const ms = Date.parse(iso) - now;
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'now';
  if (min < 60) return `in ${min} min`;
  const hours = Math.round(min / 60);
  if (hours < 20) return `in ${hours} h`;
  const days = Math.round(hours / 24);
  if (days <= 1) return 'tomorrow';
  if (days < 30) return `in ${days} days`;
  const months = Math.round(days / 30);
  return months <= 1 ? 'in 1 month' : `in ${months} months`;
}
