import { Platform } from 'react-native';

/**
 * Runtime configuration. Development talks to the local API; release builds will read values
 * from react-native-config flavours (dev / staging / prod) once those are set up.
 */
const DEV_API_URL = Platform.select({
  android: 'http://10.0.2.2:4000', // Android emulator's address for the host machine
  default: 'http://localhost:4000',
});

export const config = {
  apiUrl: __DEV__ ? DEV_API_URL : 'https://api.voxa.app',
  requestTimeoutMs: 15_000,
  /**
   * RevenueCat public SDK keys (they ship inside the app; they are not secrets). Empty means
   * purchases are off in this build: the paywall says so instead of failing.
   */
  revenueCat: {
    ios: '',
    android: '',
  },
  /**
   * Google sign-in OAuth client ids (public, not secrets). `webClientId` is the "Web
   * application" client in the Google Cloud project; iOS also needs its own client id and the
   * reversed id as a URL scheme. Empty: the Google button is hidden.
   */
  google: {
    webClientId: '',
    iosClientId: '',
  },
  termsUrl: 'https://voxa.app/terms',
  privacyUrl: 'https://voxa.app/privacy',
  /** For people who can't sign in (everyone else writes from Help and support). */
  supportEmail: 'support@voxa.app',
} as const;
