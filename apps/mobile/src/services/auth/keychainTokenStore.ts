import * as Keychain from 'react-native-keychain';
import type { TokenStore } from '../api/client';

const SERVICE = 'app.voxa.refresh-token';

/** Refresh token lives in the iOS Keychain / Android Keystore, never in plain storage. */
export const keychainTokenStore: TokenStore = {
  async getRefreshToken() {
    const result = await Keychain.getGenericPassword({ service: SERVICE });
    return result ? result.password : null;
  },
  async setRefreshToken(token) {
    await Keychain.setGenericPassword('voxa', token, {
      service: SERVICE,
      accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  },
  async clear() {
    await Keychain.resetGenericPassword({ service: SERVICE });
  },
};
