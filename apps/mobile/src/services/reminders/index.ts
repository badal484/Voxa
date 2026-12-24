import notifee, { AndroidImportance, TriggerType } from '@notifee/react-native';
import type { NotificationPreferences } from '@voxa/shared';
import { en } from '../../i18n/en';
import { createMMKV } from 'react-native-mmkv';

/**
 * Daily practice reminders scheduled on the phone, so they arrive with no connection and no
 * server round trip. The next week is booked ahead and rebooked whenever the app opens, the
 * plan changes or the settings change. Today's is skipped once the learner has practised.
 */
const CHANNEL = 'reminders';
const DAYS_AHEAD = 7;
const DEFAULT_HOUR = 19; // same as the server, when the learner chose no time
const IDS_KEY = 'reminderIds';
const store = createMMKV({ id: 'voxa.reminders' });

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function inQuietHours(t: number, start: string, end: string): boolean {
  const s = minutes(start);
  const e = minutes(end);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}

/** When the next reminders go off (local time). Pure, for tests. */
export function reminderTimes(
  now: Date,
  prefs: Pick<NotificationPreferences, 'reminderTime' | 'quietStart' | 'quietEnd' | 'categories'>,
  practisedToday: boolean,
  days = DAYS_AHEAD,
): Date[] {
  if (prefs.categories.reminders?.push === false) return [];
  let at = prefs.reminderTime ? minutes(prefs.reminderTime) : DEFAULT_HOUR * 60;
  // A reminder time inside quiet hours waits for them to end (as the server does).
  if (inQuietHours(at, prefs.quietStart, prefs.quietEnd)) at = minutes(prefs.quietEnd);
  const out: Date[] = [];
  for (let d = 0; out.length < days && d <= days; d++) {
    if (d === 0 && practisedToday) continue;
    const t = new Date(now);
    t.setDate(now.getDate() + d);
    t.setHours(Math.floor(at / 60), at % 60, 0, 0);
    if (t.getTime() > now.getTime() + 60_000) out.push(t);
  }
  return out.slice(0, days);
}

async function cancelBooked() {
  const ids = (store.getString(IDS_KEY) ?? '').split(',').filter(Boolean);
  if (ids.length) await notifee.cancelTriggerNotifications(ids);
  store.remove(IDS_KEY);
}

/** Rebooks the coming week. Never throws: a reminder is not worth a crash. */
export async function syncReminders(
  prefs: NotificationPreferences | undefined,
  practisedToday: boolean,
  now = new Date(),
): Promise<void> {
  try {
    await cancelBooked();
    if (!prefs) return;
    const times = reminderTimes(now, prefs, practisedToday);
    if (!times.length) return;
    await notifee.createChannel({
      id: CHANNEL,
      name: en.reminders.channel,
      importance: AndroidImportance.DEFAULT,
    });
    const ids: string[] = [];
    for (const [i, t] of times.entries()) {
      const id = `reminder-${t.toISOString().slice(0, 10)}`;
      await notifee.createTriggerNotification(
        {
          id,
          title: en.reminders.title,
          body: en.reminders.bodies[i % en.reminders.bodies.length],
          data: { deepLink: 'voxa://today' },
          android: { channelId: CHANNEL, pressAction: { id: 'default' } },
        },
        { type: TriggerType.TIMESTAMP, timestamp: t.getTime() },
      );
      ids.push(id);
    }
    store.set(IDS_KEY, ids.join(','));
  } catch {
    // Notifications blocked or the OS refused: the server's push is the backup.
  }
}

/** On sign-out: nothing should remind a signed-out phone. */
export const clearReminders = () => cancelBooked().catch(() => undefined);
