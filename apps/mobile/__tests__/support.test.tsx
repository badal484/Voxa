import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { HELP_ARTICLES, type SupportTicket } from '@voxa/shared';
import type { ReactElement } from 'react';
import { ContactSupportScreen } from '../src/features/support/ContactSupportScreen';
import { HelpScreen, searchHelp } from '../src/features/support/HelpScreen';
import { SupportTicketScreen } from '../src/features/support/SupportTicketScreen';
import { api } from '../src/services/api';
import { ApiClientError } from '../src/services/api/errors';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: View,
    SafeAreaProvider: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((c) => c.clear()));
function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
beforeEach(() => {
  jest.restoreAllMocks();
  mockNavigate.mockReset();
});

const ticket = (over: Partial<SupportTicket> = {}): SupportTicket => ({
  id: '0190a3f0-0000-7000-8000-000000000001',
  number: 1001,
  category: 'billing',
  subject: 'My minutes ran out early',
  status: 'waiting',
  unread: false,
  createdAt: new Date().toISOString(),
  lastMessageAt: new Date().toISOString(),
  messages: [
    {
      id: 'm1',
      from: 'learner',
      authorName: null,
      body: 'My minutes ran out early',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'm2',
      from: 'team',
      authorName: 'Sam',
      body: 'We fixed it, sorry!',
      createdAt: new Date().toISOString(),
    },
  ],
  ...over,
});

describe('help centre', () => {
  it('finds answers by every word, ignoring case and accents', () => {
    expect(searchHelp('').length).toBe(HELP_ARTICLES.length);
    expect(searchHelp('REFUND').map((a) => a.id)).toContain('refund');
    expect(searchHelp('microphone settings').map((a) => a.id)).toContain('mic_not_working');
    expect(searchHelp('zzzz')).toEqual([]);
  });

  it('opens an answer, searches and leads to the contact form', async () => {
    jest.spyOn(api, 'supportTickets').mockResolvedValue({ items: [], unread: 0 });
    await renderWithQuery(<HelpScreen />);
    await fireEvent.press(screen.getByLabelText('Can I get a refund?'));
    expect(screen.getByText(/reportaproblem\.apple\.com/)).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('help-search'), 'nothing matches this');
    expect(screen.getByText(/No answers match/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('help-contact'));
    expect(mockNavigate).toHaveBeenCalledWith('ContactSupport', {});
  });

  it('shows new replies on the way to your requests', async () => {
    jest.spyOn(api, 'supportTickets').mockResolvedValue({
      items: [{ ...ticket(), unread: true }],
      unread: 1,
    });
    await renderWithQuery(<HelpScreen />);
    expect(await screen.findByText('Your requests (1 new reply)')).toBeTruthy();
  });
});

describe('contacting support', () => {
  const navigation = { replace: jest.fn(), navigate: jest.fn() };
  const route = (params = {}) => ({ key: 'c', name: 'ContactSupport', params }) as never;

  it('asks for a little more, then sends and opens the request', async () => {
    const create = jest.spyOn(api, 'createSupportTicket').mockResolvedValue(ticket());
    await renderWithQuery(
      <ContactSupportScreen navigation={navigation as never} route={route()} />,
    );
    // Reporting a reply only makes sense from a conversation.
    expect(screen.queryByText('Report a reply from Maya')).toBeNull();
    await fireEvent.press(screen.getByText('Payments and plans'));
    await fireEvent.changeText(screen.getByTestId('contact-message'), 'Help');
    await fireEvent.press(screen.getByTestId('contact-send'));
    expect(screen.getByText(/at least 10 characters/)).toBeTruthy();
    expect(create).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('contact-message'), 'My minutes ran out early');
    await fireEvent.press(screen.getByTestId('contact-send'));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        category: 'billing',
        message: 'My minutes ran out early',
      }),
    );
    expect(navigation.replace).toHaveBeenCalledWith('SupportTicket', { ticketId: ticket().id });
  });

  it('reports a reply with its conversation, and explains a full inbox', async () => {
    const create = jest
      .spyOn(api, 'createSupportTicket')
      .mockRejectedValue(new ApiClientError('CONFLICT', 'Too many', 409));
    await renderWithQuery(
      <ContactSupportScreen
        navigation={navigation as never}
        route={route({ category: 'report_reply', sessionId: 's1' })}
      />,
    );
    await fireEvent.changeText(
      screen.getByTestId('contact-message'),
      'Maya said my sentence was wrong.',
    );
    await fireEvent.press(screen.getByTestId('contact-send'));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'report_reply', sessionId: 's1' }),
      ),
    );
    expect(await screen.findByText(/several open requests/)).toBeTruthy();
  });
});

describe('a request', () => {
  const route = { key: 't', name: 'SupportTicket', params: { ticketId: ticket().id } } as never;

  it('shows the thread and sends a reply', async () => {
    jest.spyOn(api, 'supportTicket').mockResolvedValue(ticket());
    jest.spyOn(api, 'supportTickets').mockResolvedValue({ items: [], unread: 0 });
    const reply = jest.spyOn(api, 'replySupportTicket').mockResolvedValue(
      ticket({
        status: 'open',
        messages: [
          ...ticket().messages,
          {
            id: 'm3',
            from: 'learner',
            authorName: null,
            body: 'Thanks!',
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    );
    await renderWithQuery(<SupportTicketScreen navigation={{} as never} route={route} />);
    expect(await screen.findByText('We fixed it, sorry!')).toBeTruthy();
    expect(screen.getByLabelText('Sam: We fixed it, sorry!')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('ticket-reply'), 'Thanks!');
    await fireEvent.press(screen.getByTestId('ticket-send'));
    await waitFor(() => expect(reply).toHaveBeenCalledWith(ticket().id, 'Thanks!'));
    expect(await screen.findByText('Thanks!')).toBeTruthy();
  });
});
