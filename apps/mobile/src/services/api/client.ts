import { apiErrorSchema, type TokenPair } from '@voxa/shared';
import { ApiClientError, SESSION_ENDING_CODES } from './errors';

export interface TokenStore {
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string): Promise<void>;
  clear(): Promise<void>;
}

export interface ApiClientOptions {
  baseUrl: string;
  tokenStore: TokenStore;
  /** Called once when the session can't be renewed (signed out elsewhere, token stolen, account disabled). */
  onSessionEnded: () => void;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Send the access token (default true). */
  auth?: boolean;
}

/** Renew the access token this long before it expires, to avoid a wasted 401 round trip. */
const EARLY_REFRESH_MS = 30_000;

export class ApiClient {
  private access: { token: string; expiresAt: number } | null = null;
  private refreshInFlight: Promise<void> | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly opts: ApiClientOptions) {
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.now = opts.now ?? Date.now;
  }

  /** Store a fresh token pair after sign-in or refresh. */
  async setSession(pair: TokenPair): Promise<void> {
    this.access = { token: pair.accessToken, expiresAt: Date.parse(pair.accessTokenExpiresAt) };
    await this.opts.tokenStore.setRefreshToken(pair.refreshToken);
  }

  async clearSession(): Promise<void> {
    this.access = null;
    await this.opts.tokenStore.clear();
  }

  async hasStoredSession(): Promise<boolean> {
    return (await this.opts.tokenStore.getRefreshToken()) !== null;
  }

  /**
   * Renew tokens. Concurrent callers share one network request, because the server treats a
   * second use of the same refresh token as theft and revokes the session.
   */
  refreshSession(): Promise<void> {
    this.refreshInFlight ??= this.doRefresh().finally(() => {
      this.refreshInFlight = null;
    });
    return this.refreshInFlight;
  }

  private async doRefresh(): Promise<void> {
    const refreshToken = await this.opts.tokenStore.getRefreshToken();
    if (!refreshToken) {
      await this.endSession();
      throw new ApiClientError('UNAUTHENTICATED', 'Please sign in', 401);
    }
    try {
      const pair = await this.send<TokenPair>(
        '/v1/auth/refresh',
        { method: 'POST', body: { refreshToken } },
        null,
      );
      await this.setSession(pair);
    } catch (err) {
      if (err instanceof ApiClientError && SESSION_ENDING_CODES.has(err.code))
        await this.endSession();
      throw err;
    }
  }

  private async endSession(): Promise<void> {
    await this.clearSession();
    this.opts.onSessionEnded();
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const auth = options.auth ?? true;
    if (!auth) return this.send<T>(path, options, null);

    if (!this.access || this.access.expiresAt - this.now() < EARLY_REFRESH_MS)
      await this.refreshSession();
    try {
      return await this.send<T>(path, options, this.access?.token ?? null);
    } catch (err) {
      // The token may have been revoked or expired on the server: renew once and retry.
      if (
        err instanceof ApiClientError &&
        (err.code === 'TOKEN_EXPIRED' || err.code === 'UNAUTHENTICATED')
      ) {
        await this.refreshSession();
        return this.send<T>(path, options, this.access?.token ?? null);
      }
      throw err;
    }
  }

  private async send<T>(path: string, options: RequestOptions, token: string | null): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.opts.timeoutMs ?? 15_000);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.opts.baseUrl}${path}`, {
        method: options.method ?? 'GET',
        headers: {
          Accept: 'application/json',
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch {
      if (controller.signal.aborted) throw new ApiClientError('TIMEOUT', 'Request timed out');
      throw new ApiClientError('NETWORK', 'Network request failed');
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 204) return undefined as T;
    const text = await res.text();
    const json: unknown = text ? safeJson(text) : undefined;
    if (res.ok) return json as T;

    const parsed = apiErrorSchema.safeParse(json);
    if (parsed.success) {
      const e = parsed.data.error;
      throw new ApiClientError(e.code, e.message, res.status, e.details, e.requestId);
    }
    throw new ApiClientError('UNKNOWN', `Unexpected response (${res.status})`, res.status);
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
