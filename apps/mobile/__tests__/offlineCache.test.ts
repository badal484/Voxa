import type { Me } from '@voxa/shared';
import { createQueryClient, startQueryCache } from '../src/app/queryClient';
import { api, apiClient } from '../src/services/api';
import { ApiClientError } from '../src/services/api/errors';
import { storage } from '../src/services/storage/mmkv';
import {
  CACHE_MAX_AGE_MS,
  cachedProfile,
  persistQueryCache,
  restoreQueryCache,
} from '../src/services/storage/queryCache';
import { useSession } from '../src/stores/session';

const me = { id: 'u1', profile: { onboardingCompletedAt: '2026-06-01T00:00:00Z' } } as Me;

beforeEach(() => {
  jest.useFakeTimers();
  storage.remove('query-cache-v1');
  storage.remove('profile-v1');
  useSession.setState({ status: 'signedIn', me: null });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('offline cache', () => {
  it('saves allowed screens only, and restores them in a fresh app', async () => {
    const first = createQueryClient();
    const stop = persistQueryCache(first, 10);
    await first.fetchQuery({ queryKey: ['today'], queryFn: async () => ({ minutes: 12 }) });
    await first.fetchQuery({ queryKey: ['offer'], queryFn: async () => ({ title: 'Half off' }) });
    jest.advanceTimersByTime(20);
    stop();

    const next = createQueryClient();
    restoreQueryCache(next);
    expect(next.getQueryData(['today'])).toEqual({ minutes: 12 });
    expect(next.getQueryData(['offer'])).toBeUndefined(); // offers expire: never kept
  });

  it('drops answers older than a week', async () => {
    const first = createQueryClient();
    const stop = persistQueryCache(first, 10);
    await first.fetchQuery({ queryKey: ['progress'], queryFn: async () => ({ level: 'B1' }) });
    jest.advanceTimersByTime(20);
    stop();
    const next = createQueryClient();
    restoreQueryCache(next, Date.now() + CACHE_MAX_AGE_MS + 1);
    expect(next.getQueryData(['progress'])).toBeUndefined();
    expect(storage.getString('query-cache-v1')).toBeUndefined();
  });

  it('wipes cached answers and the profile when the learner signs out', async () => {
    const client = createQueryClient();
    const stop = startQueryCache(client);
    await client.fetchQuery({ queryKey: ['inbox'], queryFn: async () => ({ unread: 2 }) });
    jest.advanceTimersByTime(1100);
    useSession.setState({ me });
    expect(cachedProfile.load()).toEqual(me);
    expect(storage.getString('query-cache-v1')).toBeTruthy();

    useSession.setState({ status: 'signedOut', me: null });
    expect(client.getQueryData(['inbox'])).toBeUndefined();
    expect(storage.getString('query-cache-v1')).toBeUndefined();
    expect(cachedProfile.load()).toBeNull();
    stop();
  });

  it('opens with the saved profile when the phone is offline at launch', async () => {
    cachedProfile.save(me);
    useSession.setState({ status: 'booting', me: null });
    jest.spyOn(apiClient, 'hasStoredSession').mockResolvedValue(true);
    jest.spyOn(api, 'me').mockRejectedValue(new ApiClientError('NETWORK', 'offline'));
    await useSession.getState().boot();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', me });
  });
});
