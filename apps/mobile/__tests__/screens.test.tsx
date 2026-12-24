import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Entitlement, NotebookCard } from '@voxa/shared';
import { Linking } from 'react-native';
import { milestoneFor } from '../src/features/celebrate/milestones';
import { ChooseCoachScreen } from '../src/features/coach/ChooseCoachScreen';
import { ScenarioDetailScreen } from '../src/features/scenario/ScenarioDetailScreen';
import { searchEverything } from '../src/features/search/search';
import { StreakEventScreen } from '../src/features/streak/StreakEventScreen';
import { SubscriptionScreen } from '../src/features/subscription/SubscriptionScreen';
import { WordSheet } from '../src/features/words/WordSheet';
import { en } from '../src/i18n/en';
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
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    dispatch: mockDispatch,
    canGoBack: () => false,
  }),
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
  plan: 'pro',
  status: 'active',
  store: 'play_store',
  expiresAt: '2027-01-20T00:00:00Z',
  willRenew: true,
  usage: { talkMinutesToday: 2, dailyTalkMinutes: 30, remainingMinutes: 28 },
  ...over,
});

const setMe = (profile: object) =>
  useSession.setState({
    status: 'signedIn',
    me: {
      id: 'u1',
      email: 'priya@example.com',
      createdAt: '2026-12-01T00:00:00.000Z',
      teenMode: false,
      childMode: false,
      profile: { displayName: 'Priya', nativeLanguage: 'hi', coach: 'maya', ...profile } as never,
    } as never,
  });

beforeEach(() => {
  jest.restoreAllMocks();
  mockNavigate.mockReset();
  mockGoBack.mockReset();
  mockDispatch.mockReset();
  mockParams = undefined;
  setMe({});
});

describe('streak moments', () => {
  it('says a freeze kept the streak, with the freezes left', async () => {
    mockParams = {
      streak: {
        days: 6,
        best: 6,
        practisedToday: false,
        freezesLeft: 0,
        freezesPerMonth: 1,
        event: { type: 'frozen', id: 'frozen:2026-12-23', days: 1 },
      },
    };
    await renderWithQuery(<StreakEventScreen />);
    expect(screen.getByText(en.streak.savedTitle)).toBeTruthy();
    expect(screen.getByLabelText(en.streak.freezesA11y(0, 1))).toBeTruthy();
  });

  it('celebrates only real milestones', () => {
    expect(milestoneFor(7)).toBe(7);
    expect(milestoneFor(30)).toBe(30);
    expect(milestoneFor(8)).toBeNull();
  });
});

describe('choose your coach', () => {
  it('saves the coach and names it in the app', async () => {
    const update = jest.spyOn(api, 'updateProfile').mockImplementation(async (body) => {
      return {
        ...useSession.getState().me!,
        profile: { ...useSession.getState().me!.profile, ...body },
      } as never;
    });
    await renderWithQuery(<ChooseCoachScreen />);
    await fireEvent.press(screen.getByTestId('coach-arjun'));
    await fireEvent.press(screen.getByTestId('coach-save'));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ coach: 'arjun' }));
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    expect(en.conversation.waitingForCoach).toBe('Arjun is joining…');
    await act(async () => setMe({}));
    expect(en.conversation.waitingForCoach).toBe('Maya is joining…');
  });
});

describe('scenario detail and search', () => {
  it('shows the phrases and the partner, then starts', async () => {
    mockParams = { scenarioId: 'cafe_order' };
    await renderWithQuery(<ScenarioDetailScreen />);
    expect(screen.getByText('“To take away, please.”')).toBeTruthy();
    expect(screen.getByText('A barista')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('scenario-start'));
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'REPLACE',
        payload: expect.objectContaining({ name: 'Conversation' }),
      }),
    );
  });

  it('names the learner’s coach in the first chat', async () => {
    setMe({ coach: 'grace' });
    mockParams = { scenarioId: 'first_chat' };
    await renderWithQuery(<ScenarioDetailScreen />);
    expect(screen.getByText('Meet Grace')).toBeTruthy();
  });

  it('finds conversations, notebook items and help', () => {
    const card = {
      id: 'c1',
      original: 'I am agree',
      corrected: 'I agree',
      explanation: 'Agree is a verb.',
    };
    const r = searchEverything('agree', [card, card] as NotebookCard[]);
    expect(r.notebook).toHaveLength(1);
    expect(searchEverything('café', []).scenarios.map((s) => s.id)).toContain('cafe_order');
    expect(searchEverything('cancel', []).help.length).toBeGreaterThan(0);
    expect(searchEverything('a', []).scenarios).toEqual([]);
  });
});

describe('tap a word', () => {
  it('explains the word in the learner’s language and saves it', async () => {
    mockParams = { word: 'Deadline' };
    jest.spyOn(api, 'lookupWord').mockResolvedValue({
      word: 'deadline',
      ipa: '/ˈdedlaɪn/',
      partOfSpeech: 'noun',
      stress: 'DEAD-line',
      meaning: 'The time by which something must be finished.',
      translation: 'समय सीमा',
      example: 'The deadline is on Friday.',
    });
    const save = jest.spyOn(api, 'saveWord').mockResolvedValue(undefined);
    await renderWithQuery(<WordSheet />);
    expect(await screen.findByText('DEAD-line')).toBeTruthy();
    expect(screen.getByText('समय सीमा')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('word-save'));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        word: 'deadline',
        meaning: 'The time by which something must be finished.',
        translation: 'समय सीमा',
      }),
    );
    expect(await screen.findByText(en.word.saved)).toBeTruthy();
  });
});

describe('subscription', () => {
  it('helps fix a payment problem in the store', async () => {
    jest.spyOn(api, 'billing').mockResolvedValue(entitlement({ status: 'billing_issue' }));
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderWithQuery(<SubscriptionScreen />);
    expect(await screen.findByText(en.sub.problemTitle)).toBeTruthy();
    await fireEvent.press(screen.getByText(en.sub.fixPlay));
    expect(open).toHaveBeenCalledWith(
      'https://play.google.com/store/account/subscriptions?package=app.voxa',
    );
  });

  it('asks why (optional), then opens the store to cancel', async () => {
    jest.spyOn(api, 'billing').mockResolvedValue(entitlement());
    const tell = jest.spyOn(api, 'cancelFeedback').mockResolvedValue(undefined);
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderWithQuery(<SubscriptionScreen />);
    await fireEvent.press(await screen.findByText(en.sub.cancel));
    await fireEvent.press(screen.getByText(en.sub.reasons.not_using));
    await fireEvent.press(screen.getByText(en.sub.continueCancel));
    await waitFor(() => expect(tell).toHaveBeenCalledWith({ reason: 'not_using' }));
    await waitFor(() => expect(open).toHaveBeenCalled());
  });
});

describe('Google sign-in', () => {
  it('signs in with Google when it is set up, and backs out quietly', async () => {
    const { config } = require('../src/config');
    const { EmailScreen } = require('../src/features/auth/EmailScreen');
    const { GoogleSignin } = require('@react-native-google-signin/google-signin');
    (config.google as { webClientId: string }).webClientId =
      'web-client.apps.googleusercontent.com';
    const auth = {
      accessToken: 'a',
      accessTokenExpiresAt: '2027-01-01T00:00:00Z',
      refreshToken: 'r'.repeat(40),
      refreshTokenExpiresAt: '2027-02-01T00:00:00Z',
      isNewUser: true,
    };
    const google = jest.spyOn(api, 'googleSignIn').mockResolvedValue(auth);
    const signIn = jest.fn(async () => undefined);
    useSession.setState({ status: 'signedOut', me: null, signIn } as never);
    await renderWithQuery(
      <EmailScreen navigation={{ navigate: mockNavigate } as never} route={{} as never} />,
    );
    await fireEvent.press(screen.getByTestId('google-sign-in'));
    await waitFor(() => expect(google).toHaveBeenCalledWith('google-id-token'));
    expect(signIn).toHaveBeenCalledWith(auth);

    GoogleSignin.signIn.mockResolvedValueOnce({ type: 'cancelled', data: null });
    google.mockClear();
    await fireEvent.press(screen.getByTestId('google-sign-in'));
    await waitFor(() => expect(GoogleSignin.signIn).toHaveBeenCalledTimes(2));
    expect(google).not.toHaveBeenCalled();
    (config.google as { webClientId: string }).webClientId = '';
  });

  it('hides the Google button until it is set up', async () => {
    const { EmailScreen } = require('../src/features/auth/EmailScreen');
    await renderWithQuery(
      <EmailScreen navigation={{ navigate: mockNavigate } as never} route={{} as never} />,
    );
    expect(screen.queryByTestId('google-sign-in')).toBeNull();
  });
});

describe('Parent consent', () => {
  const kid = (status: string, parentEmail: string | null = null) =>
    ({
      id: 'u',
      email: 'kid@example.com',
      createdAt: '2026-01-01T00:00:00Z',
      teenMode: true,
      childMode: true,
      parentalConsent: { status, parentEmail },
      profile: { coach: 'maya', displayName: 'Sam' },
    }) as never;

  it("sends the parent's email, then waits and re-checks", async () => {
    const { ParentConsentScreen } = require('../src/features/consent/ParentConsentScreen');
    const refreshMe = jest.fn(async () => undefined);
    useSession.setState({ status: 'signedIn', me: kid('needed'), refreshMe } as never);
    const ask = jest
      .spyOn(api, 'requestParentalConsent')
      .mockResolvedValue({ status: 'pending', parentEmail: 'm•••@example.com' });
    await renderWithQuery(<ParentConsentScreen />);
    expect(screen.getByText('Ask a parent first')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('consent-email'), 'kid@example.com');
    await fireEvent.press(screen.getByTestId('consent-send'));
    await waitFor(() => expect(ask).toHaveBeenCalledWith('kid@example.com'));
    expect(refreshMe).toHaveBeenCalled();

    await act(async () => useSession.setState({ me: kid('pending', 'm•••@example.com') } as never));
    expect(screen.getByText('Waiting for your parent')).toBeTruthy();
    expect(screen.getByText(/m•••@example\.com/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('consent-check'));
    await waitFor(() => expect(refreshMe).toHaveBeenCalledTimes(2));

    await act(async () => useSession.setState({ me: kid('granted') } as never));
    expect(screen.getByText('Your parent said yes')).toBeTruthy();
  });

  it('checks the email before sending', async () => {
    const { ParentConsentScreen } = require('../src/features/consent/ParentConsentScreen');
    useSession.setState({ status: 'signedIn', me: kid('needed') } as never);
    const ask = jest.spyOn(api, 'requestParentalConsent');
    ask.mockClear();
    await renderWithQuery(<ParentConsentScreen />);
    await fireEvent.changeText(screen.getByTestId('consent-email'), 'not-an-email');
    await fireEvent.press(screen.getByTestId('consent-send'));
    expect(screen.getByText('Check the email address')).toBeTruthy();
    expect(ask).not.toHaveBeenCalled();
  });
});
