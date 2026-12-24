/** The only place the admin panel talks to the API. The session token lives in memory and
 * sessionStorage (cleared when the tab closes), never in localStorage. */
const KEY = 'voxa.admin.token';
let token: string | null =
  typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(KEY) : null;
let onSignedOut: () => void = () => undefined;

export function setToken(t: string | null) {
  token = t;
  if (t) sessionStorage.setItem(KEY, t);
  else sessionStorage.removeItem(KEY);
}
export const hasToken = () => token !== null;
export const whenSignedOut = (fn: () => void) => {
  onSignedOut = fn;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

const BASE = (import.meta.env.VITE_API_URL ?? '') + '/admin/v1';

export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(BASE + path, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as {
    error?: { code: string; message: string; details?: unknown };
  };
  if (!res.ok) {
    const e = data.error ?? { code: 'INTERNAL', message: `Request failed (${res.status})` };
    if (res.status === 401 && e.code === 'UNAUTHENTICATED' && token) {
      setToken(null);
      onSignedOut();
    }
    throw new ApiError(res.status, e.code, e.message, e.details);
  }
  return data as T;
}

export const post = <T = unknown>(path: string, body: unknown = {}) =>
  api<T>(path, { method: 'POST', body });
export const put = <T = unknown>(path: string, body: unknown) =>
  api<T>(path, { method: 'PUT', body });
export const patch = <T = unknown>(path: string, body: unknown) =>
  api<T>(path, { method: 'PATCH', body });

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
