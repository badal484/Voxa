import { getApps } from '@react-native-firebase/app';
import {
  getCrashlytics,
  log,
  recordError,
  setCrashlyticsCollectionEnabled,
} from '@react-native-firebase/crashlytics';

/**
 * Crash reports (Firebase Crashlytics). They carry the error, the app version, the device model
 * and the last screens visited: never the learner's name, email, account id or what they said.
 * Off in development and until Firebase is set up in the app.
 */
const available = () => getApps().length > 0;

export async function startCrashReporting(): Promise<void> {
  if (!available()) return;
  await setCrashlyticsCollectionEnabled(getCrashlytics(), !__DEV__).catch(() => undefined);
}

/** A breadcrumb, e.g. the screen the learner opened (route names only). */
export function crashLog(message: string): void {
  if (!available()) return;
  log(getCrashlytics(), message.slice(0, 200));
}

/** Reports an error that the app recovered from or that ended in the error screen. */
export function reportError(error: unknown, where: string): void {
  if (__DEV__) console.warn(`[${where}]`, error);
  if (!available()) return;
  const err = error instanceof Error ? error : new Error(String(error));
  recordError(getCrashlytics(), err, where);
}
