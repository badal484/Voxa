import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ConversationDetail } from '@voxa/shared';
import { FeedbackScreen } from '../src/features/conversation/FeedbackScreen';
import {
  coachIsPresent,
  formatClock,
  isFeedbackSettled,
  latestCaptions,
  orbModeFor,
} from '../src/features/conversation/helpers';
import { PractiseScreen } from '../src/features/practise/PractiseScreen';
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
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const base: ConversationDetail = {
  id: 's1',
  scenarioId: 'interview_about_you',
  status: 'completed',
  feedbackStatus: 'ready',
  startedAt: '2026-12-23T10:00:00.000Z',
  endedAt: '2026-12-23T10:05:00.000Z',
  durationSeconds: 300,
  createdAt: '2026-12-23T10:00:00.000Z',
  praise: 'You explained your testing work clearly.',
  transcript: [],
  stats: { learnerTurns: 9, learnerWords: 240, wordsPerMinute: 80 },
  corrections: [
    {
      id: 'c1',
      position: 1,
      category: 'grammar',
      original: 'I am working here since three years',
      corrected: "I've been working here for three years",
      explanation: 'Use the present perfect with "for" for a period up to now.',
      explanationNative: 'अभी तक चल रहे समय के लिए "for" के साथ present perfect का प्रयोग करें।',
    },
  ],
};

const clients: QueryClient[] = [];
afterEach(() => {
  // Stop polling and cache timers so Jest can exit.
  clients.splice(0).forEach((c) => c.clear());
});

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const feedbackProps = (replace = jest.fn(), goBack = jest.fn()) => ({
  navigation: { replace, goBack } as never,
  route: {
    key: 'Feedback',
    name: 'Feedback',
    params: { sessionId: 's1', scenarioId: 'interview_about_you' },
  } as never,
});

beforeEach(() => {
  jest.restoreAllMocks();
  mockNavigate.mockReset();
  useSession.setState({
    status: 'signedIn',
    me: {
      id: 'u1',
      email: 'priya@example.com',
      createdAt: '2026-12-01T00:00:00.000Z',
      teenMode: false,
      childMode: false,
      profile: { nativeLanguage: 'hi', goal: 'job_interview' } as never,
    },
  });
});

describe('conversation helpers', () => {
  it('maps coach states to orb modes', () => {
    expect(orbModeFor('speaking')).toBe('speaking');
    expect(orbModeFor('initializing')).toBe('idle');
    expect(coachIsPresent('listening')).toBe(true);
    expect(coachIsPresent('connecting')).toBe(false);
  });

  it('picks the latest caption per speaker', () => {
    const items = [
      { text: 'Hello!', participantInfo: { identity: 'agent-1' } },
      { text: 'Hi Maya', participantInfo: { identity: 'u1' } },
      { text: 'Tell me about yourself.', participantInfo: { identity: 'agent-1' } },
      { text: '  ', participantInfo: { identity: 'u1' } },
    ];
    expect(latestCaptions(items, 'agent-1')).toEqual({
      coach: 'Tell me about yourself.',
      learner: 'Hi Maya',
    });
  });

  it('formats the countdown', () => {
    expect(formatClock(125)).toBe('2:05');
    expect(formatClock(-3)).toBe('0:00');
  });

  it('keeps polling until the coach has saved and feedback is final', () => {
    expect(isFeedbackSettled(undefined)).toBe(false);
    expect(isFeedbackSettled({ ...base, status: 'active', feedbackStatus: 'pending' })).toBe(false);
    expect(isFeedbackSettled({ ...base, feedbackStatus: 'processing' })).toBe(false);
    expect(isFeedbackSettled({ ...base, feedbackStatus: 'skipped' })).toBe(true);
    expect(isFeedbackSettled(base)).toBe(true);
  });
});

describe('FeedbackScreen', () => {
  it('shows praise, the fix, and the explanation in the learner’s language', async () => {
    jest.spyOn(api, 'conversation').mockResolvedValue(base);
    // Offline for the streak: feedback still works.
    jest.spyOn(api, 'today').mockRejectedValue(new Error('offline'));
    const replace = jest.fn();
    await renderWithQuery(<FeedbackScreen {...feedbackProps(replace)} />);
    expect(await screen.findByText(base.praise!)).toBeTruthy();
    expect(screen.getByText("I've been working here for three years")).toBeTruthy();
    expect(screen.getByText('240')).toBeTruthy();

    await fireEvent.press(screen.getByText('Explain in हिन्दी'));
    expect(screen.getByText(base.corrections[0]!.explanationNative!)).toBeTruthy();

    await fireEvent.press(screen.getByText('Practise again'));
    expect(replace).toHaveBeenCalledWith('Conversation', { scenarioId: 'interview_about_you' });
  });

  it('explains when there was too little speech for feedback', async () => {
    jest
      .spyOn(api, 'conversation')
      .mockResolvedValue({ ...base, feedbackStatus: 'skipped', corrections: [] });
    await renderWithQuery(<FeedbackScreen {...feedbackProps()} />);
    expect(await screen.findByText('Let’s talk a bit more next time')).toBeTruthy();
  });

  it('waits while the conversation is being reviewed', async () => {
    jest.spyOn(api, 'conversation').mockResolvedValue({ ...base, feedbackStatus: 'processing' });
    await renderWithQuery(<FeedbackScreen {...feedbackProps()} />);
    expect(await screen.findByText('Maya is reviewing your conversation…')).toBeTruthy();
  });
});

describe('PractiseScreen', () => {
  it('puts conversations for the learner’s goal first and opens one', async () => {
    jest.spyOn(api, 'conversations').mockResolvedValue({ items: [] });
    await renderWithQuery(<PractiseScreen />);
    expect(screen.getByText('For your goal')).toBeTruthy();
    await fireEvent.press(screen.getByText('Tell me about yourself'));
    expect(mockNavigate).toHaveBeenCalledWith('ScenarioDetail', {
      scenarioId: 'interview_about_you',
    });
  });
});
