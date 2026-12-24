import { MARKETING_CATEGORIES, type NotificationCategory } from '@voxa/shared';
import { createHash } from 'node:crypto';

/** Spec: at most 2 pushes a day, 1 marketing push a day and 3 a week. Account messages are exempt. */
export const CAPS = { pushesPerDay: 2, marketingPerDay: 1, marketingPerWeek: 3 } as const;
/** After this many ignored pushes in a row, reminders slow down to one every other day. */
export const FATIGUE_IGNORED = 5;

export interface GateInput {
  category: NotificationCategory;
  /** Push enabled for this category (account is always on). */
  pushEnabled: boolean;
  marketingConsent: boolean;
  teen: boolean;
  holdout: boolean;
  /** Learner's local time, HH:MM. */
  localTime: string;
  quietStart: string;
  quietEnd: string;
  /** Scheduled messages can wait for a better time; a webhook-triggered one can't. */
  deferrable: boolean;
  hasDevice: boolean;
  pushesToday: number;
  marketingToday: number;
  marketingThisWeek: number;
  ignoredInARow: number;
  remindersLast2Days: number;
}

export type GateDecision =
  | { action: 'send'; push: boolean; inbox: boolean; note?: string }
  | { action: 'suppress'; reason: string }
  | { action: 'defer'; reason: string };

const minutes = (hhmm: string) => {
  const [h = '0', m = '0'] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
};

/** Quiet hours may cross midnight (22:00–08:00). */
export function inQuietHours(local: string, start: string, end: string): boolean {
  const t = minutes(local);
  const s = minutes(start);
  const e = minutes(end);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}

/** Stable 0–99 bucket per learner, for the holdout group. */
export function holdoutBucket(userId: string): number {
  return createHash('sha256').update(`holdout:${userId}`).digest().readUInt32BE(0) % 100;
}

/**
 * Decides whether, and how, a message reaches a learner. Pure, so every rule is unit tested:
 * consent, category preferences, quiet hours, caps, fatigue and the holdout group.
 */
export function decide(i: GateInput): GateDecision {
  const account = i.category === 'account';
  const marketing = (MARKETING_CATEGORIES as readonly string[]).includes(i.category);
  const reminder = i.category === 'reminders';

  if (!account && i.holdout) return { action: 'suppress', reason: 'holdout' };
  if (marketing && i.teen) return { action: 'suppress', reason: 'teen' };
  if (marketing && !i.marketingConsent) return { action: 'suppress', reason: 'no_consent' };
  // A reminder nobody will see is noise in the inbox.
  if (reminder && !i.pushEnabled) return { action: 'suppress', reason: 'category_off' };

  const quiet = inQuietHours(i.localTime, i.quietStart, i.quietEnd);
  if (quiet && i.deferrable) return { action: 'defer', reason: 'quiet_hours' };

  let push = i.hasDevice && (account || i.pushEnabled);
  let note: string | undefined;
  if (push && !account) {
    if (quiet) [push, note] = [false, 'quiet_hours'];
    else if (i.pushesToday >= CAPS.pushesPerDay) [push, note] = [false, 'daily_cap'];
    else if (
      marketing &&
      (i.marketingToday >= CAPS.marketingPerDay || i.marketingThisWeek >= CAPS.marketingPerWeek)
    )
      [push, note] = [false, 'marketing_cap'];
    else if (reminder && i.ignoredInARow >= FATIGUE_IGNORED && i.remindersLast2Days > 0)
      [push, note] = [false, 'fatigue'];
  }
  // Reminders only make sense as a push; everything else stays in the inbox.
  if (reminder && !push) return { action: 'suppress', reason: note ?? 'no_device' };
  return { action: 'send', push, inbox: true, ...(note ? { note } : {}) };
}
