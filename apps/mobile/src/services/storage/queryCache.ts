import { dehydrate, hydrate, type DehydratedState, type QueryClient } from '@tanstack/react-query';
import type { Me } from '@voxa/shared';
import { storage } from './mmkv';

const CACHE_KEY = 'query-cache-v1';
const PROFILE_KEY = 'profile-v1';
/** Older answers are dropped rather than shown as if current. */
export const CACHE_MAX_AGE_MS = 7 * 24 * 3600_000;

/** Screens worth showing from the last visit when the phone is offline. Not offers (they expire)
 * or store packages (prices come from the store). */
export const PERSISTED_QUERIES: ReadonlySet<string> = new Set([
  'today',
  'progress',
  'notebook',
  'memories',
  'conversations',
  'billing',
  'inbox',
  'notification-prefs',
  'support',
]);

/** Puts the last saved answers back into the cache; screens show them and refetch at once. */
export function restoreQueryCache(client: QueryClient, now = Date.now()): void {
  const raw = storage.getString(CACHE_KEY);
  if (!raw) return;
  try {
    const saved = JSON.parse(raw) as { savedAt: number; state: DehydratedState };
    if (now - saved.savedAt > CACHE_MAX_AGE_MS) return clearQueryCache();
    hydrate(client, saved.state);
  } catch {
    clearQueryCache();
  }
}

/** Saves the allowed queries shortly after any of them loads. Returns a stop function. */
export function persistQueryCache(client: QueryClient, delayMs = 1000): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    timer = null;
    const state = dehydrate(client, {
      shouldDehydrateQuery: (q) =>
        q.state.status === 'success' && PERSISTED_QUERIES.has(String(q.queryKey[0])),
    });
    storage.set(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), state }));
  };
  const stop = client.getQueryCache().subscribe((e) => {
    if (e.type === 'updated' && e.action.type === 'success' && !timer) {
      timer = setTimeout(save, delayMs);
    }
  });
  return () => {
    stop();
    if (timer) clearTimeout(timer);
  };
}

export function clearQueryCache(): void {
  storage.remove(CACHE_KEY);
}

/** The signed-in learner's profile, so the app opens offline. */
export const cachedProfile = {
  load(): Me | null {
    const raw = storage.getString(PROFILE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Me;
    } catch {
      return null;
    }
  },
  save: (me: Me) => storage.set(PROFILE_KEY, JSON.stringify(me)),
  clear: () => void storage.remove(PROFILE_KEY),
};
