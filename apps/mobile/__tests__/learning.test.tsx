import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AssessmentDetail, Notebook, NotebookCard, TodayPlan } from '@voxa/shared';
import { AssessmentResultScreen } from '../src/features/assessment/AssessmentResultScreen';
import { PlacementIntroScreen } from '../src/features/assessment/PlacementIntroScreen';
import {
  assessmentItemFrom,
  hintSuggestions,
  isAssessmentSettled,
} from '../src/features/conversation/helpers';
import { heroFor, HomeScreen } from '../src/features/home/HomeScreen';
import { formatInterval } from '../src/features/notebook/interval';
import { NotebookScreen } from '../src/features/notebook/NotebookScreen';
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

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((c) => c.clear()));

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  jest.restoreAllMocks();
  mockNavigate.mockReset();
  // Home also shows the inbox bell, minutes left and any offer: keep those quiet here.
  jest.spyOn(api, 'inbox').mockResolvedValue({ items: [], unread: 0 });
  jest.spyOn(api, 'billing').mockRejectedValue(new Error('not in this test'));
  jest.spyOn(api, 'activeOffer').mockResolvedValue({ offer: null });
  useSession.setState({
    status: 'signedIn',
    me: {
      id: 'u1',
      email: 'priya@example.com',
      createdAt: '2026-12-01T00:00:00.000Z',
      teenMode: false,
      childMode: false,
      profile: {
        displayName: 'Priya',
        nativeLanguage: 'hi',
        goal: 'job_interview',
        dailyMinutes: 15,
        cefrLevel: 'B1',
        score: 49,
      } as never,
    },
    refreshMe: jest.fn(async () => {}),
  });
});

describe('learning helpers', () => {
  it('reads the test question from the coach’s attributes', () => {
    const item = {
      id: 'a2_day',
      kind: 'answer',
      prompt: 'Tell me about your day',
      display: null,
      index: 2,
      total: 7,
    };
    expect(assessmentItemFrom({ 'voxa.assessment': JSON.stringify(item) })).toEqual(item);
    expect(assessmentItemFrom({ 'voxa.assessment': '' })).toBeNull();
    expect(assessmentItemFrom({ 'voxa.assessment': '{broken' })).toBeNull();
    expect(assessmentItemFrom(undefined)).toBeNull();
  });

  it('accepts only well-formed hints', () => {
    expect(hintSuggestions('{"suggestions":["I test apps."]}')).toEqual(['I test apps.']);
    expect(hintSuggestions('nope')).toEqual([]);
    expect(hintSuggestions('{"suggestions":"x"}')).toEqual([]);
  });

  it('formats review intervals', () => {
    const now = Date.parse('2026-12-23T10:00:00Z');
    expect(formatInterval('2026-12-23T10:10:00Z', now)).toBe('in 10 min');
    expect(formatInterval('2026-12-24T10:00:00Z', now)).toBe('tomorrow');
    expect(formatInterval('2026-12-27T10:00:00Z', now)).toBe('in 4 days');
    expect(formatInterval('2027-03-01T10:00:00Z', now)).toBe('in 2 months');
    expect(isAssessmentSettled({ status: 'active' })).toBe(false);
    expect(isAssessmentSettled({ status: 'completed' })).toBe(true);
  });
});

const plan: TodayPlan = {
  action: { kind: 'conversation', scenarioId: 'interview_about_you' },
  reason: 'Practise for job interviews, with For and since.',
  focus: [{ id: 'g.for_since', title: 'For and since' }],
  reviewDue: 3,
  streakDays: 4,
  streak: {
    days: 4,
    best: 4,
    practisedToday: false,
    freezesLeft: 1,
    freezesPerMonth: 1,
    event: null,
  },
  alternatives: ['interview_strengths'],
};

describe('Home', () => {
  it('builds the hero from the plan', () => {
    expect(heroFor({ ...plan, action: { kind: 'placement' } }).title).toBe('Find your level');
    expect(heroFor({ ...plan, action: { kind: 'checkin' } }).title).toBe('Progress check-in');
    expect(heroFor(plan).sub).toBe(plan.reason);
  });

  it('shows why, the focus, reviews and the streak, and starts today’s conversation', async () => {
    jest.spyOn(api, 'today').mockResolvedValue(plan);
    await renderWithQuery(<HomeScreen />);
    expect(await screen.findByText(plan.reason)).toBeTruthy();
    expect(screen.getByText('For and since')).toBeTruthy();
    expect(screen.getByLabelText('Review, 3')).toBeTruthy();
    expect(screen.getByLabelText('4 Day streak')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('today-start'));
    expect(mockNavigate).toHaveBeenCalledWith('Conversation', {
      scenarioId: 'interview_about_you',
    });
  });

  it('sends a new learner to the placement test', async () => {
    jest
      .spyOn(api, 'today')
      .mockResolvedValue({ ...plan, action: { kind: 'placement' }, focus: [] });
    await renderWithQuery(<HomeScreen />);
    await fireEvent.press(await screen.findByTestId('today-start'));
    expect(mockNavigate).toHaveBeenCalledWith('PlacementIntro', { kind: 'placement' });
  });
});

describe('placement intro', () => {
  it('asks for a self-rating, then starts the spoken test', async () => {
    const replace = jest.fn();
    await render(
      <PlacementIntroScreen
        navigation={{ replace, goBack: jest.fn() } as never}
        route={{ key: 'p', name: 'PlacementIntro', params: { kind: 'placement' } } as never}
      />,
    );
    await fireEvent.press(screen.getByTestId('placement-start'));
    expect(replace).not.toHaveBeenCalled(); // needs a rating first
    await fireEvent.press(screen.getByTestId('self-rating-3'));
    await fireEvent.press(screen.getByTestId('placement-start'));
    expect(replace).toHaveBeenCalledWith('Conversation', {
      scenarioId: 'placement',
      assessment: { kind: 'placement', selfRating: 3 },
    });
  });
});

const result: AssessmentDetail = {
  id: 'a1',
  kind: 'checkin',
  status: 'completed',
  score: 56,
  cefrLevel: 'B1+',
  range: [51, 61],
  previousScore: 49,
  subScores: { range: 60, accuracy: 48, fluency: 58, coherence: 57, pronunciation: null },
  strengths: ['Range of words and grammar'],
  focus: ['Grammar accuracy'],
  plan: { targetLevel: 'B2', targetScore: 64, weeks: 9, dailyMinutes: 15 },
  beginner: false,
  completedAt: '2026-12-23T10:00:00.000Z',
};

describe('assessment result', () => {
  it('shows the score, change, range, strengths, focus and plan, then refreshes the profile', async () => {
    jest.spyOn(api, 'assessment').mockResolvedValue(result);
    await renderWithQuery(
      <AssessmentResultScreen
        navigation={{ replace: jest.fn(), goBack: jest.fn() } as never}
        route={{ key: 'r', name: 'AssessmentResult', params: { assessmentId: 'a1' } } as never}
      />,
    );
    expect(await screen.findByText('+7 since last time')).toBeTruthy();
    expect(screen.getByText('Likely between 51 and 61')).toBeTruthy();
    expect(screen.getByText('Range of words and grammar')).toBeTruthy();
    expect(screen.getByText('Grammar accuracy')).toBeTruthy();
    expect(screen.getByText('About 9 weeks to B2 with 15 minutes a day.')).toBeTruthy();
    await waitFor(() => expect(useSession.getState().refreshMe).toHaveBeenCalled());
  });

  it('offers a retry when the test stopped early', async () => {
    jest
      .spyOn(api, 'assessment')
      .mockResolvedValue({ ...result, status: 'abandoned', score: null });
    const replace = jest.fn();
    await renderWithQuery(
      <AssessmentResultScreen
        navigation={{ replace, goBack: jest.fn() } as never}
        route={{ key: 'r', name: 'AssessmentResult', params: { assessmentId: 'a1' } } as never}
      />,
    );
    await fireEvent.press(await screen.findByText('Try again'));
    expect(replace).toHaveBeenCalledWith('PlacementIntro', { kind: 'checkin' });
  });
});

const card = (id: string): NotebookCard => ({
  id,
  category: 'grammar',
  original: `wrong ${id}`,
  corrected: `right ${id}`,
  explanation: 'Because.',
  explanationNative: null,
  dueAt: '2026-12-23T10:00:00.000Z',
  beaten: false,
  createdAt: '2026-12-22T10:00:00.000Z',
  intervals: {
    again: '2026-12-23T10:10:00.000Z',
    hard: '2026-12-24T10:00:00.000Z',
    good: '2026-12-26T10:00:00.000Z',
    easy: '2027-01-05T10:00:00.000Z',
  },
});

describe('notebook', () => {
  it('reviews due cards one by one, reveal first, then rate', async () => {
    const notebook: Notebook = {
      due: [card('1'), card('2')],
      dueCount: 2,
      total: 5,
      beaten: 1,
      nextDueAt: null,
      recent: [card('1')],
    };
    jest.spyOn(api, 'notebook').mockResolvedValue(notebook);
    const review = jest.spyOn(api, 'reviewCard').mockImplementation(async (id) => card(id));
    await renderWithQuery(<NotebookScreen />);

    await fireEvent.press(await screen.findByTestId('notebook-start'));
    expect(screen.getByText('wrong 1')).toBeTruthy();
    expect(screen.queryByText('right 1')).toBeNull(); // hidden until revealed
    await fireEvent.press(screen.getByTestId('reveal'));
    expect(screen.getByText('right 1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('rate-good'));
    await waitFor(() => expect(screen.getByText('wrong 2')).toBeTruthy());
    expect(review).toHaveBeenCalledWith('1', 'good');

    await fireEvent.press(screen.getByTestId('reveal'));
    await fireEvent.press(screen.getByTestId('rate-again'));
    expect(await screen.findByText('Review finished')).toBeTruthy();
    expect(review).toHaveBeenLastCalledWith('2', 'again');
  });

  it('says when the learner is caught up', async () => {
    jest.spyOn(api, 'notebook').mockResolvedValue({
      due: [],
      dueCount: 0,
      total: 2,
      beaten: 0,
      nextDueAt: null,
      recent: [],
    });
    await renderWithQuery(<NotebookScreen />);
    expect(await screen.findByText('All caught up')).toBeTruthy();
  });
});
