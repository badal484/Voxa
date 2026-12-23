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
} as const;
