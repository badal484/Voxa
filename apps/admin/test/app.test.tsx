import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { setToken } from '../src/api';
import { withHelpAnswer } from '../src/pages/Support';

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

  it('answers a support request: AI draft, check, send', async () => {
    setToken('tok');
    const now = new Date().toISOString();
    const item = {
      id: 't1',
      number: 1001,
      category: 'billing',
      subject: 'My minutes ran out early',
      status: 'open',
      priority: 'high',
      learner: { id: 'u1', displayName: 'Priya', plan: 'pro', childMode: false },
      assignee: null,
      lastFrom: 'learner',
      createdAt: now,
      lastMessageAt: now,
    };
    const detail = {
      ...item,
      context: { platform: 'android', appVersion: '1.0.0', osVersion: '15', sessionId: null },
      learnerProfile: {
        nativeLanguage: 'hi',
        cefrLevel: 'B1',
        ageBand: '25_34',
        teenMode: false,
        joinedAt: now,
        todayMinutesUsed: 30,
        todayMinutesLimit: 30,
      },
      messages: [
        {
          id: 'm1',
          from: 'learner',
          authorName: null,
          body: 'My minutes ran out early',
          createdAt: now,
        },
      ],
    };
    let sent: unknown;
    mockApi({
      'GET /auth/me': () => ({
        json: me('support', ['dashboard.read', 'users.read', 'support.read', 'support.write']),
      }),
      'GET /dashboard': () => ({ json: dashboard }),
      'GET /support/tickets': () => ({
        json: { items: [item], counts: { open: 1, waiting: 0, resolved: 0 } },
      }),
      'GET /support/tickets/t1': () => ({ json: detail }),
      'POST /support/tickets/t1/draft': () => ({
        json: { draft: 'Hi Priya, sorry! [Agent: check usage]\n\nVoxa Support' },
      }),
      'POST /support/tickets/t1/messages': (b) => {
        sent = b;
        return { json: { ...detail, status: 'waiting' } };
      },
    });
    renderApp();
    fireEvent.click(await screen.findByRole('link', { name: 'Support' }));
    fireEvent.click(await screen.findByRole('link', { name: /#1001 My minutes ran out early/ }));
    expect(await screen.findByText('30 / 30')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Draft a reply with AI' }));
    const box = screen.getByLabelText('Message') as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toContain('Hi Priya'));
    // Agent notes must go before anything can be sent.
    expect((screen.getByRole('button', { name: 'Send reply' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.change(box, { target: { value: 'Hi Priya, we fixed it.\n\nVoxa Support' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send and resolve' }));
    await waitFor(() =>
      expect(sent).toEqual({
        message: 'Hi Priya, we fixed it.\n\nVoxa Support',
        internal: false,
        resolve: true,
      }),
    );
  });

  it('builds a reply from a help answer', () => {
    expect(withHelpAnswer('', 'Tap Restore.', 'Priya')).toBe(
      'Hi Priya,\n\nTap Restore.\n\nVoxa Support',
    );
    expect(withHelpAnswer('Hi Priya,\n\nSorry!\n\nVoxa Support', 'Tap Restore.', 'Priya')).toBe(
      'Hi Priya,\n\nSorry!\n\nTap Restore.\n\nVoxa Support',
    );
    expect(withHelpAnswer('Hi,', 'Tap Restore.', null)).toBe('Hi,\n\nTap Restore.');
  });
});
