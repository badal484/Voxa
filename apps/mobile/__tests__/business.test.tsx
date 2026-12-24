import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ActiveOffer, Entitlement, Inbox, NotificationPreferences } from '@voxa/shared';
import { Alert } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';
import { allowanceLine, HomeScreen } from '../src/features/home/HomeScreen';
import { InboxScreen, timeAgo } from '../src/features/notifications/InboxScreen';
import { NotificationSettingsScreen } from '../src/features/notifications/NotificationSettingsScreen';
import { openDeepLink } from '../src/features/notifications/linking';
import {
  offerEndsLabel,
  orderPackages,
  PaywallScreen,
} from '../src/features/paywall/PaywallScreen';
import { RedeemCodeScreen } from '../src/features/paywall/RedeemCodeScreen';
import { planLabel, ProfileScreen } from '../src/features/profile/ProfileScreen';
import { api } from '../src/services/api';
import { useSession } from '../src/stores/session';

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: View,
    SafeAreaProvider: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
let mockParams: object | undefined;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, dispatch: mockDispatch }),
  useRoute: () => ({ params: mockParams }),
}));

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((c) => c.clear()));
function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const entitlement = (over: Partial<Entitlement> = {}): Entitlement => ({
  plan: 'free',
  status: 'free',
  store: null,
  expiresAt: null,
  willRenew: false,
  usage: { talkMinutesToday: 2, dailyTalkMinutes: 5, remainingMinutes: 3.4 },
  ...over,
});
const offer = (over: Partial<ActiveOffer> = {}): ActiveOffer => ({
  id: 'uo1',
  offerId: 'o1',
  type: 'discount',
  title: 'Welcome back',
  label: '40% off your first year',
  expiresAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
  store: {},
  ...over,
});

beforeEach(() => {
  jest.restoreAllMocks();
  mockNavigate.mockReset();
  mockGoBack.mockReset();
  mockDispatch.mockReset();
  mockParams = undefined;
  useSession.setState({
    status: 'signedIn',
    me: {
      id: 'u1',
      email: 'priya@example.com',
      createdAt: '2026-12-01T00:00:00.000Z',
      teenMode: false,
      childMode: false,
      profile: { displayName: 'Priya' } as never,
    } as never,
  });
});

describe('plan and offer helpers', () => {
  it('shows a real offer end, and nothing once it has passed', () => {
    const now = new Date('2026-06-10T12:00:00Z');
    expect(offerEndsLabel('2026-06-10T17:00:00Z', now)).toBe('Offer ends in 5 h');
    expect(offerEndsLabel('2026-06-10T11:00:00Z', now)).toBeNull();
    expect(offerEndsLabel(null, now)).toBeNull();
    expect(offerEndsLabel('2026-06-14T12:00:00Z', now)).toMatch(/^Offer ends /);
  });

  it('puts the yearly plan first and shows at most two', () => {
    const pkg = (packageType: string) =>
      ({ identifier: packageType, packageType }) as unknown as PurchasesPackage;
    expect(
      orderPackages([pkg('MONTHLY'), pkg('WEEKLY'), pkg('ANNUAL')]).map((p) => p.packageType),
    ).toEqual(['ANNUAL', 'MONTHLY']);
  });

  it('describes the plan honestly', () => {
    expect(planLabel(entitlement())).toBe('Free');
    expect(planLabel(entitlement({ plan: 'pro', status: 'billing_issue' }))).toContain(
      'Payment problem',
    );
    expect(
      planLabel(
        entitlement({ plan: 'pro', status: 'cancelled_active', expiresAt: '2026-07-01T00:00:00Z' }),
      ),
    ).toMatch(/^Pro · Ends /);
    expect(planLabel(undefined)).toBe('—');
  });

  it('shows minutes left only on the free plan', () => {
    expect(allowanceLine(entitlement())).toBe('3 min of practice left today');
    expect(allowanceLine(entitlement({ plan: 'pro' }))).toBeNull();
  });

  it('formats inbox times and routes deep links', () => {
    const now = new Date('2026-06-10T12:00:00Z');
    expect(timeAgo('2026-06-10T11:30:00Z', now)).toBe('30 min ago');
    expect(timeAgo('2026-06-09T12:00:00Z', now)).toBe('yesterday');
    const nav = { navigate: jest.fn() };
    openDeepLink(nav, 'voxa://notebook');
    openDeepLink(nav, 'voxa://offer');
    openDeepLink(nav, 'https://evil.example');
    expect(nav.navigate.mock.calls).toEqual([
      ['Main', { screen: 'Notebook' }],
      ['Paywall', { reason: 'offer' }],
      ['Main', { screen: 'Today' }],
    ]);
  });
});

describe('Home', () => {
  it('shows the offer banner, the minutes left and the unread bell', async () => {
    jest.spyOn(api, 'today').mockRejectedValue(new Error('offline'));
    jest.spyOn(api, 'inbox').mockResolvedValue({ items: [], unread: 2 });
    jest.spyOn(api, 'billing').mockResolvedValue(entitlement());
    jest.spyOn(api, 'activeOffer').mockResolvedValue({ offer: offer() });
    await renderWithQuery(<HomeScreen />);
    await fireEvent.press(await screen.findByTestId('home-offer'));
    expect(mockNavigate).toHaveBeenCalledWith('Paywall', { reason: 'offer' });
    expect(await screen.findByLabelText('Inbox, 2 unread')).toBeTruthy();
  });
});

describe('Paywall', () => {
  it('says plainly when purchases are not set up, and still offers a code', async () => {
    jest.spyOn(api, 'activeOffer').mockResolvedValue({ offer: null });
    mockParams = { reason: 'limit' };
    await renderWithQuery(<PaywallScreen />);
    expect(await screen.findByText("You've used today's free practice")).toBeTruthy();
    expect(await screen.findByText("Purchases aren't set up in this build yet.")).toBeTruthy();
    await fireEvent.press(screen.getByText('I have a code'));
    expect(mockNavigate).toHaveBeenCalledWith('RedeemCode');
  });

  it('claims a free-access offer and records that it was shown', async () => {
    jest
      .spyOn(api, 'activeOffer')
      .mockResolvedValue({ offer: offer({ type: 'grant', label: '7 days of Pro free' }) });
    const shown = jest.spyOn(api, 'offerShown').mockResolvedValue(undefined);
    const claim = jest
      .spyOn(api, 'claimOffer')
      .mockResolvedValue({ plan: 'pro', days: 7, expiresAt: '2026-06-17T00:00:00Z' });
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderWithQuery(<PaywallScreen />);
    await fireEvent.press(await screen.findByText('Claim free access'));
    await waitFor(() => expect(claim).toHaveBeenCalledWith('uo1'));
    expect(shown).toHaveBeenCalledWith('uo1');
    // Straight to what the plan now includes.
    await waitFor(() =>
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'REPLACE',
          payload: expect.objectContaining({ name: 'PurchaseSuccess' }),
        }),
      ),
    );
  });
});

describe('Inbox', () => {
  it('marks a message read and opens its link', async () => {
    const inbox: Inbox = {
      unread: 1,
      items: [
        {
          id: 'n1',
          category: 'reminders',
          title: '3 words to review',
          body: 'Two minutes keeps them.',
          deepLink: 'voxa://notebook',
          createdAt: new Date().toISOString(),
          readAt: null,
        },
      ],
    };
    jest.spyOn(api, 'inbox').mockResolvedValue(inbox);
    const read = jest.spyOn(api, 'markRead').mockResolvedValue(undefined);
    await renderWithQuery(<InboxScreen />);
    await fireEvent.press(await screen.findByText('3 words to review'));
    expect(read).toHaveBeenCalledWith('n1');
    expect(mockNavigate).toHaveBeenCalledWith('Main', { screen: 'Notebook' });
  });
});

describe('Notification settings', () => {
  it("shows the learner's own quiet hours and saves a new choice", async () => {
    const prefs: NotificationPreferences = {
      categories: {},
      quietStart: '23:30',
      quietEnd: '07:30',
      reminderTime: null,
      marketingConsent: false,
    };
    jest.spyOn(api, 'notificationPreferences').mockResolvedValue(prefs);
    const save = jest
      .spyOn(api, 'updateNotificationPreferences')
      .mockImplementation(async (b) => ({ ...prefs, ...b }) as NotificationPreferences);
    await renderWithQuery(<NotificationSettingsScreen />);
    expect(await screen.findByText(/Nothing buzzes from 23:30 to 07:30/)).toBeTruthy();
    expect(screen.getByLabelText('Quiet from 23:30 to 07:30')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Quiet from 21:00 to 07:00'));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({ quietStart: '21:00', quietEnd: '07:00' }),
    );
  });
});

describe('Your data', () => {
  it('emails the learner a copy of their data', async () => {
    jest.spyOn(api, 'billing').mockResolvedValue(entitlement({ plan: 'free' }));
    const exportData = jest
      .spyOn(api, 'exportData')
      .mockResolvedValue({ sentTo: 'priya@example.com' });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderWithQuery(<ProfileScreen />);
    await fireEvent.press(screen.getByText('Email me a copy of my data'));
    await waitFor(() => expect(exportData).toHaveBeenCalled());
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith('Your data', expect.stringContaining('priya@example.com')),
    );
  });
});

describe('Redeem code', () => {
  it('upper-cases the code and shows what it unlocked', async () => {
    const redeem = jest.spyOn(api, 'redeemCode').mockResolvedValue({
      plan: 'pro',
      days: 30,
      entitlement: entitlement({ plan: 'pro', status: 'granted' }),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderWithQuery(<RedeemCodeScreen />);
    await fireEvent.changeText(screen.getByPlaceholderText('e.g. TEACHER25'), 'teacher25');
    await fireEvent.press(screen.getByText('Redeem'));
    await waitFor(() => expect(redeem).toHaveBeenCalledWith('TEACHER25'));
    expect(alert).toHaveBeenCalledWith('Redeem a code', 'Pro unlocked for 30 days.');
  });
});
