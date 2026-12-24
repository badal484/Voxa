import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { setToken } from '../src/api';

type Handler = (body: unknown) => { status?: number; json: unknown };

function mockApi(routes: Record<string, Handler>) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${url.replace('/admin/v1', '').split('?')[0]}`;
      calls.push(key);
      const h = routes[key];
      if (!h)
        return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: key } }), {
          status: 404,
        });
      const r = h(init?.body ? JSON.parse(String(init.body)) : undefined);
      return new Response(JSON.stringify(r.json), { status: r.status ?? 200 });
    }),
  );
  return calls;
}

const renderApp = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <App />
    </QueryClientProvider>,
  );

const me = (role: string, permissions: string[]) => ({
  id: 'a1',
  email: 'ana@voxa.test',
  name: 'Ana',
  role,
  permissions,
});
const dashboard = {
  learners: { total: 1200, newToday: 14 },
  practice: { sessionsToday: 88, minutesToday: 640, activeToday: 71, activeWeek: 300 },
  subscriptions: { trials: 9, paying: 41, billingIssues: 1, newPaidToday: 3 },
  webhooks: { failedToday: 0, lastAt: null },
  notifications: { sentToday: 100, openedToday: 25 },
  at: new Date().toISOString(),
};

beforeEach(() => {
  setToken(null);
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('admin panel', () => {
  it('signs in with an emailed code and sets up the authenticator', async () => {
    const calls = mockApi({
      'POST /auth/request-code': () => ({ status: 202, json: { ok: true } }),
      'POST /auth/verify-code': (b) => {
        expect(b).toEqual({ email: 'ana@voxa.test', code: '123456' });
        return { json: { token: 'tok', next: 'enrol_totp', expiresAt: new Date().toISOString() } };
      },
      'POST /auth/totp/enrol': () => ({
        json: {
          secret: 'JBSWY3DPEHPK3PXP',
          otpauthUri: 'otpauth://totp/Voxa%20Admin:ana?secret=JBSWY3DPEHPK3PXP',
        },
      }),
      'POST /auth/totp/verify': (b) =>
        (b as { code: string }).code === '654321'
          ? { json: { token: '', next: 'done', expiresAt: '' } }
          : {
              status: 400,
              json: {
                error: { code: 'TOTP_INVALID', message: 'That authenticator code is not right.' },
              },
            },
      'GET /auth/me': () => ({
        json: me('super_admin', ['dashboard.read', 'users.read', 'admins.manage']),
      }),
      'GET /dashboard': () => ({ json: dashboard }),
    });
    renderApp();
    fireEvent.change(screen.getByLabelText('Work email'), { target: { value: 'Ana@Voxa.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Email me a code' }));
    fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('JBSWY3DPEHPK3PXP')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Code from the app'), { target: { value: '111111' } });
    fireEvent.click(screen.getByRole('button', { name: 'Finish setup' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/not right/);

    fireEvent.change(screen.getByLabelText('Code from the app'), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Finish setup' }));
    expect(await screen.findByText('1,200')).toBeTruthy();
    expect(screen.getByText('25% opened')).toBeTruthy();
    expect(sessionStorage.getItem('voxa.admin.token')).toBe('tok');
    expect(calls).toContain('POST /auth/totp/enrol');
  });

  it('shows only the sections a role may open', async () => {
    setToken('tok');
    mockApi({
      'GET /auth/me': () => ({
        json: me('support', ['dashboard.read', 'users.read', 'campaigns.read']),
      }),
      'GET /dashboard': () => ({ json: dashboard }),
    });
    renderApp();
    const nav = await screen.findByRole('navigation', { name: 'Sections' });
    await waitFor(() => expect(nav.textContent).toContain('Users'));
    expect(nav.textContent).toContain('Campaigns');
    expect(nav.textContent).not.toContain('Admins');
    expect(nav.textContent).not.toContain('Audit log');
  });

  it('goes back to sign-in when the session ends', async () => {
    setToken('expired');
    mockApi({
      'GET /auth/me': () => ({
        status: 401,
        json: { error: { code: 'UNAUTHENTICATED', message: 'Your admin session has ended.' } },
      }),
    });
    renderApp();
    expect(await screen.findByLabelText('Work email')).toBeTruthy();
    expect(sessionStorage.getItem('voxa.admin.token')).toBeNull();
  });
});
