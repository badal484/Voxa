import { QueryClient } from '@tanstack/react-query';
import {
  clearQueryCache,
  persistQueryCache,
  restoreQueryCache,
} from '../services/storage/queryCache';
import { useSession } from '../stores/session';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    // Kept a day so answers restored at launch are still there when a screen opens.
    defaultOptions: { queries: { retry: 2, staleTime: 30_000, gcTime: 24 * 3600_000 } },
  });
}

/** Restores last visit's answers, keeps saving them, and wipes them when the learner signs out
 * or the session ends, so the next person on this phone never sees them. */
export function startQueryCache(client: QueryClient): () => void {
  restoreQueryCache(client);
  const stopSaving = persistQueryCache(client);
  const stopWatching = useSession.subscribe((s, prev) => {
    if (s.status === 'signedOut' && prev.status !== 'signedOut') {
      client.clear();
      clearQueryCache();
    }
  });
  return () => {
    stopSaving();
    stopWatching();
  };
}
