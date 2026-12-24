import { storage } from './mmkv';

/** One-time moments (a streak saved, a milestone) the app has already shown on this phone. */
const KEY = (id: string) => `seen:${id}`;
export const hasSeen = (id: string) => storage.getString(KEY(id)) === '1';
export const markSeen = (id: string) => storage.set(KEY(id), '1');
