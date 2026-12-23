import { createMMKV } from 'react-native-mmkv';
import type { StateStorage } from 'zustand/middleware';

/** Fast key-value storage for non-secret app state (onboarding answers, settings, caches). */
export const storage = createMMKV({ id: 'voxa-app' });

export const zustandStorage: StateStorage = {
  getItem: (name) => storage.getString(name) ?? null,
  setItem: (name, value) => storage.set(name, value),
  removeItem: (name) => void storage.remove(name),
};
