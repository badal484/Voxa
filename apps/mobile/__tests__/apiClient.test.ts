import type { TokenPair } from '@voxa/shared';
import { ApiClient, type TokenStore } from '../src/services/api/client';
import { ApiClientError } from '../src/services/api/errors';

function memoryStore(initial: string | null = null): TokenStore & { value: string | null } {
  const s = {
    value: initial,
    getRefreshToken: async () => s.value,
    setRefreshToken: async (t: string) => {
      s.value = t;
    },
    clear: async () => {
      s.value = null;
    },
  };
  return s;
}

const NOW = Date.parse('2026-12-23T10:00:00Z');
const pair = (n: number, ttlMs = 15 * 60_000): TokenPair => ({
  accessToken: `access-${n}`,
  accessTokenExpiresAt: new Date(NOW + ttlMs).toISOString(),
  refreshToken: `refresh-token-number-${n}-xxxxxxxxxx`,
  refreshTokenExpiresAt: new Date(NOW + 30 * 86_400_000).toISOString(),
});

const json = (status: number, body: unknown) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  }) as unknown as Response;

function setup(
  responder: (url: string, init: RequestInit) => Response | Promise<Response>,
  refresh: string | null = 'stored-refresh-token-123456',
) {
  const store = memoryStore(refresh);
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const onSessionEnded = jest.fn();
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return responder(url, init);
  }) as unknown as typeof fetch;
  const client = new ApiClient({
    baseUrl: 'https://api.test',
    tokenStore: store,
    onSessionEnded,
    fetchImpl,
    now: () => NOW,
  });
  return { client, store, calls, onSessionEnded };
}

describe('ApiClient', () => {
  it('refreshes once for concurrent requests and sends the bearer token', async () => {
    let refreshes = 0;
    const { client, calls, store } = setup((url) => {
      if (url.endsWith('/v1/auth/refresh')) {
        refreshes++;
        return json(200, pair(refreshes));
      }
      return json(200, { ok: true });
    });

    await Promise.all([
      client.request('/v1/me'),
      client.request('/v1/me'),
      client.request('/v1/me'),
    ]);

    expect(refreshes).toBe(1);
    const authed = calls.filter((c) => c.url.endsWith('/v1/me'));
    expect(authed).toHaveLength(3);
    expect((authed[0]!.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer access-1',
    );
    expect(store.value).toBe(pair(1).refreshToken);
  });

  it('renews and retries once when the server says the token expired', async () => {
    let meCalls = 0;
    const { client } = setup((url) => {
      if (url.endsWith('/v1/auth/refresh')) return json(200, pair(2));
      meCalls++;
      return meCalls === 1
        ? json(401, { error: { code: 'TOKEN_EXPIRED', message: 'Your session expired' } })
        : json(200, { id: 'u1' });
    });
    await client.setSession(pair(1));
    await expect(client.request('/v1/me')).resolves.toEqual({ id: 'u1' });
    expect(meCalls).toBe(2);
  });

  it('ends the session when the refresh token was reused', async () => {
    const { client, store, onSessionEnded } = setup(() =>
      json(401, {
        error: { code: 'REFRESH_TOKEN_REUSED', message: 'For your safety, please sign in again' },
      }),
    );
    await expect(client.request('/v1/me')).rejects.toMatchObject({ code: 'REFRESH_TOKEN_REUSED' });
    expect(store.value).toBeNull();
    expect(onSessionEnded).toHaveBeenCalledTimes(1);
  });

  it('keeps the session on a network error', async () => {
    const { client, store, onSessionEnded } = setup(() => {
      throw new TypeError('Network request failed');
    });
    await expect(client.request('/v1/me')).rejects.toMatchObject({ code: 'NETWORK' });
    expect(store.value).not.toBeNull();
    expect(onSessionEnded).not.toHaveBeenCalled();
  });

  it('turns validation errors into field messages', async () => {
    const { client } = setup(() =>
      json(422, {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Some fields need fixing',
          details: { fields: [{ path: 'email', message: 'Enter a valid email address' }] },
        },
      }),
    );
    const err = (await client
      .request('/v1/auth/email/request-code', { method: 'POST', body: {}, auth: false })
      .catch((e) => e)) as ApiClientError;
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err.fieldErrors).toEqual({ email: 'Enter a valid email address' });
  });
});
