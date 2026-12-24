import notifee from '@notifee/react-native';
import type { NotificationPreferences } from '@voxa/shared';
import { inQuietHours, reminderTimes, syncReminders } from '../src/services/reminders';

const prefs = (over: Partial<NotificationPreferences> = {}): NotificationPreferences =>
  ({
    categories: { reminders: { push: true, email: false } },
    quietStart: '22:00',
    quietEnd: '08:00',
    reminderTime: '18:30',
    marketingConsent: false,
    ...over,
  }) as NotificationPreferences;

// 10:00 local on a Wednesday.
const now = new Date(2026, 5, 10, 10, 0, 0);
const hm = (d: Date) => `${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;

describe('offline reminders', () => {
  it('books a week ahead at the chosen time, from today', () => {
    const t = reminderTimes(now, prefs(), false);
    expect(t).toHaveLength(7);
    expect(t.map(hm).slice(0, 2)).toEqual(['10 18:30', '11 18:30']);
  });

  it('skips today once practised, and today if the time has passed', () => {
    expect(hm(reminderTimes(now, prefs(), true)[0]!)).toBe('11 18:30');
    const evening = new Date(2026, 5, 10, 20, 0, 0);
    expect(hm(reminderTimes(evening, prefs(), false)[0]!)).toBe('11 18:30');
  });

  it('uses the evening default, waits out quiet hours, and stops when reminders are off', () => {
    expect(hm(reminderTimes(now, prefs({ reminderTime: null }), false)[0]!)).toBe('10 19:00');
    expect(hm(reminderTimes(now, prefs({ reminderTime: '23:15' }), false)[0]!)).toBe('11 8:00');
    const off = prefs({ categories: { reminders: { push: false, email: false } } as never });
    expect(reminderTimes(now, off, false)).toEqual([]);
    expect(inQuietHours(23 * 60, '22:00', '08:00')).toBe(true);
    expect(inQuietHours(12 * 60, '22:00', '08:00')).toBe(false);
    expect(inQuietHours(12 * 60, '00:00', '00:00')).toBe(false);
  });

  it('rebooks: cancels the old week before booking the new one', async () => {
    await syncReminders(prefs(), false, now);
    expect(notifee.createTriggerNotification).toHaveBeenCalledTimes(7);
    jest.mocked(notifee.createTriggerNotification).mockClear();
    await syncReminders(prefs(), true, now);
    expect(notifee.cancelTriggerNotifications).toHaveBeenCalledWith(
      expect.arrayContaining(['reminder-2026-06-10']),
    );
    expect(notifee.createTriggerNotification).toHaveBeenCalledTimes(7);
  });
});
