import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { TextConversation } from '@voxa/shared';
import { secondsLeft, TextChatScreen } from '../src/features/conversation/TextChatScreen';
import { api } from '../src/services/api';
import { ApiClientError } from '../src/services/api/errors';

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: View,
    SafeAreaProvider: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

const replace = jest.fn();
const navigation = { replace, goBack: jest.fn() } as never;
const route = { key: 'TextChat', name: 'TextChat', params: { scenarioId: 'first_chat' } } as never;

const chat = (turns: TextConversation['turns']): TextConversation => ({
  sessionId: 's1',
  status: 'active',
  maxMinutes: 5,
  endsAt: new Date(Date.now() + 5 * 60_000).toISOString(),
  turns,
});

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((c) => c.clear()));
function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <TextChatScreen navigation={navigation} route={route} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.restoreAllMocks();
  replace.mockReset();
});

describe('TextChatScreen', () => {
  it('counts down and never goes negative', () => {
    expect(secondsLeft(new Date(Date.now() + 90_000).toISOString())).toBe(90);
    expect(secondsLeft(new Date(Date.now() - 1000).toISOString())).toBe(0);
  });

  it('shows the coach, sends a message and shows the reply', async () => {
    jest
      .spyOn(api, 'openTextChat')
      .mockResolvedValue(chat([{ role: 'coach', text: 'Hi! How was your day?', atMs: 0 }]));
    const send = jest.spyOn(api, 'sendTextMessage').mockResolvedValue(
      chat([
        { role: 'coach', text: 'Hi! How was your day?', atMs: 0 },
        { role: 'learner', text: 'Good, I go to gym.', atMs: 4000 },
        { role: 'coach', text: 'Oh, you went to the gym? What did you do?', atMs: 6000 },
      ]),
    );
    await renderScreen();
    expect(await screen.findByText('Hi! How was your day?')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Write your answer…'), 'Good, I go to gym.');
    await fireEvent.press(screen.getByLabelText('Send'));
    await waitFor(() => expect(send).toHaveBeenCalledWith('s1', 'Good, I go to gym.'));
    expect(await screen.findByText('Oh, you went to the gym? What did you do?')).toBeTruthy();
  });

  it('keeps the draft when a message fails, so it can be sent again', async () => {
    jest
      .spyOn(api, 'openTextChat')
      .mockResolvedValue(chat([{ role: 'coach', text: 'Hello!', atMs: 0 }]));
    jest
      .spyOn(api, 'sendTextMessage')
      .mockRejectedValue(new ApiClientError('SERVICE_UNAVAILABLE', 'down', 503));
    await renderScreen();
    await screen.findByText('Hello!');
    await fireEvent.changeText(screen.getByLabelText('Write your answer…'), 'My answer');
    await fireEvent.press(screen.getByLabelText('Send'));
    expect(await screen.findByText("Didn't send. Tap Send to try again.")).toBeTruthy();
    expect(screen.getByDisplayValue('My answer')).toBeTruthy();
  });

  it('opens the paywall when today’s minutes are used up', async () => {
    jest
      .spyOn(api, 'openTextChat')
      .mockRejectedValue(new ApiClientError('PLAN_LIMIT_REACHED', 'limit', 402));
    await renderScreen();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('Paywall', { reason: 'limit' }));
  });
});
