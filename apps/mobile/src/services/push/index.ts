import { getApps } from '@react-native-firebase/app';
import {
  AuthorizationStatus,
  getInitialNotification,
  getMessaging,
  getToken,
  hasPermission,
  onNotificationOpenedApp,
  onTokenRefresh,
  requestPermission,
} from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import { api } from '../api';

type RemoteMessage = Parameters<Parameters<typeof onNotificationOpenedApp>[1]>[0];

const store = createMMKV({ id: 'voxa.push' });
/** Push works only in builds with the Firebase config files (see README). */
export const pushAvailable = () => getApps().length > 0;

export type PushPermission = 'granted' | 'denied' | 'undetermined';

export async function pushPermission(): Promise<PushPermission> {
  if (!pushAvailable()) return 'denied';
  if (Platform.OS === 'android') {
    if (Number(Platform.Version) < 33) return 'granted';
    return (await PermissionsAndroid.check('android.permission.POST_NOTIFICATIONS'))
      ? 'granted'
      : 'undetermined';
  }
  const s = await hasPermission(getMessaging());
  if (s === AuthorizationStatus.NOT_DETERMINED) return 'undetermined';
  return s === AuthorizationStatus.DENIED ? 'denied' : 'granted';
}

/** The system prompt; only after our own pre-prompt explained why (asked once). */
export async function askPushPermission(): Promise<boolean> {
  store.set('asked', '1');
  if (!pushAvailable()) return false;
  if (Platform.OS === 'android') {
    if (Number(Platform.Version) < 33) return true;
    return (
      (await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS')) === 'granted'
    );
  }
  const s = await requestPermission(getMessaging());
  return s === AuthorizationStatus.AUTHORIZED || s === AuthorizationStatus.PROVISIONAL;
}

export const pushPromptSeen = () => store.getString('asked') === '1';
export const markPushPromptSeen = () => store.set('asked', '1');

const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const locale = () => Intl.DateTimeFormat().resolvedOptions().locale;

/** Sends the device token (and current time zone) to the API; reruns when the token rotates. */
export async function registerForPush(): Promise<() => void> {
  if (!pushAvailable() || (await pushPermission()) !== 'granted') return () => undefined;
  const messaging = getMessaging();
  const send = async (token: string) => {
    const { deviceId } = await api.registerDevice({
      token,
      timezone: timezone(),
      locale: locale(),
      // The phone books its own daily reminder (services/reminders), so the server skips it.
      localReminders: true,
    });
    store.set('deviceId', deviceId);
  };
  try {
    await send(await getToken(messaging));
  } catch {
    // Offline or no Play services: try again next launch.
  }
  return onTokenRefresh(messaging, (t) => void send(t).catch(() => undefined));
}

/** On sign-out the device stops getting this learner's messages. */
export async function unregisterPush(): Promise<void> {
  const id = store.getString('deviceId');
  if (!id) return;
  store.remove('deviceId');
  await api.unregisterDevice(id).catch(() => undefined);
}

export function deepLinkOf(m: RemoteMessage | null): { id?: string; link?: string } | null {
  if (!m?.data) return null;
  const id = typeof m.data.notificationId === 'string' ? m.data.notificationId : undefined;
  const link = typeof m.data.deepLink === 'string' ? m.data.deepLink : undefined;
  return { id, link };
}

/** Taps on a push: from the background, or the one that launched the app. */
export function onPushOpened(handler: (p: { id?: string; link?: string }) => void): () => void {
  if (!pushAvailable()) return () => undefined;
  const messaging = getMessaging();
  void getInitialNotification(messaging).then((m) => {
    const p = deepLinkOf(m);
    if (p) handler(p);
  });
  return onNotificationOpenedApp(messaging, (m) => {
    const p = deepLinkOf(m);
    if (p) handler(p);
  });
}
