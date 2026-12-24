import type {
  SaveWordBody,
  WordInfo,
  AssessmentDetail,
  CancelFeedbackBody,
  AssessmentKind,
  AuthResponse,
  CreateAssessmentResponse,
  Memory,
  Notebook,
  NotebookCard,
  Progress,
  ReviewBody,
  TodayPlan,
  ConversationDetail,
  ConversationSummary,
  CreateConversationResponse,
  Me,
  RequestOtpResponse,
  UpdateProfileBody,
  DeviceInfo,
  ActiveOfferResponse,
  Entitlement,
  Inbox,
  NotificationPreferences,
  ParentalConsent,
  RedeemCodeResponse,
  RegisterDeviceBody,
  TextConversation,
  CreateSupportTicketBody,
  SupportTicket,
  SupportTicketSummary,
  UpdatePreferencesBody,
} from '@voxa/shared';
import { Platform } from 'react-native';
import { config } from '../../config';
import { keychainTokenStore } from '../auth/keychainTokenStore';
import { ApiClient } from './client';

let sessionEndedListener: () => void = () => {};
export const onSessionEnded = (fn: () => void) => {
  sessionEndedListener = fn;
};

export const apiClient = new ApiClient({
  baseUrl: config.apiUrl,
  tokenStore: keychainTokenStore,
  timeoutMs: config.requestTimeoutMs,
  onSessionEnded: () => sessionEndedListener(),
});

const device: DeviceInfo = {
  platform: Platform.OS === 'ios' ? 'ios' : 'android',
  appVersion: '0.1.0',
};

/** Typed endpoints. Request and response shapes come from @voxa/shared. */
export const api = {
  requestCode: (email: string) =>
    apiClient.request<RequestOtpResponse>('/v1/auth/email/request-code', {
      method: 'POST',
      body: { email },
      auth: false,
    }),
  verifyCode: (email: string, code: string) =>
    apiClient.request<AuthResponse>('/v1/auth/email/verify', {
      method: 'POST',
      body: { email, code, device },
      auth: false,
    }),
  logout: (refreshToken: string) =>
    apiClient.request<void>('/v1/auth/logout', { method: 'POST', body: { refreshToken } }),
  me: () => apiClient.request<Me>('/v1/me'),
  requestParentalConsent: (parentEmail: string) =>
    apiClient.request<ParentalConsent>('/v1/me/parental-consent', {
      method: 'POST',
      body: { parentEmail },
    }),
  googleSignIn: (idToken: string) =>
    apiClient.request<AuthResponse>('/v1/auth/google', {
      method: 'POST',
      body: { idToken, device },
      auth: false,
    }),
  updateProfile: (body: UpdateProfileBody) =>
    apiClient.request<Me>('/v1/me/profile', { method: 'PATCH', body }),
  startConversation: (scenarioId: string) =>
    apiClient.request<CreateConversationResponse>('/v1/conversations', {
      method: 'POST',
      body: { scenarioId },
    }),
  conversation: (id: string) => apiClient.request<ConversationDetail>(`/v1/conversations/${id}`),
  conversations: () =>
    apiClient.request<{ items: ConversationSummary[] }>('/v1/conversations?limit=20'),
  rateConversation: (id: string, confidence: number) =>
    apiClient.request<void>(`/v1/conversations/${id}/rating`, {
      method: 'POST',
      body: { confidence },
    }),
  startAssessment: (kind: AssessmentKind, selfRating?: number) =>
    apiClient.request<CreateAssessmentResponse>('/v1/assessments', {
      method: 'POST',
      body: selfRating ? { kind, selfRating } : { kind },
    }),
  assessment: (id: string) => apiClient.request<AssessmentDetail>(`/v1/assessments/${id}`),
  today: () => apiClient.request<TodayPlan>('/v1/plan/today'),
  progress: () => apiClient.request<Progress>('/v1/progress'),
  notebook: () => apiClient.request<Notebook>('/v1/notebook'),
  reviewCard: (id: string, rating: ReviewBody['rating']) =>
    apiClient.request<NotebookCard>(`/v1/notebook/${id}/review`, {
      method: 'POST',
      body: { rating },
    }),
  memories: () => apiClient.request<{ items: Memory[] }>('/v1/memories'),
  forgetMemory: (id: string) => apiClient.request<void>(`/v1/memories/${id}`, { method: 'DELETE' }),
  forgetAllMemories: () => apiClient.request<void>('/v1/memories', { method: 'DELETE' }),
  // Text chat (when the learner can't speak)
  openTextChat: (scenarioId: string) =>
    apiClient.request<TextConversation>('/v1/conversations/text', {
      method: 'POST',
      body: { scenarioId },
    }),
  sendTextMessage: (id: string, text: string) =>
    apiClient.request<TextConversation>(`/v1/conversations/${id}/messages`, {
      method: 'POST',
      body: { text },
    }),
  endTextChat: (id: string) =>
    apiClient.request<{ queued: boolean }>(`/v1/conversations/${id}/end`, {
      method: 'POST',
      body: {},
    }),
  // Plans and purchases
  billing: () => apiClient.request<Entitlement>('/v1/billing'),
  /** After a purchase or restore: asks the server to check the store now. */
  refreshBilling: () =>
    apiClient.request<Entitlement>('/v1/billing/refresh', { method: 'POST', body: {} }),
  redeemCode: (code: string) =>
    apiClient.request<RedeemCodeResponse>('/v1/billing/redeem', { method: 'POST', body: { code } }),
  activeOffer: () =>
    apiClient.request<ActiveOfferResponse>(`/v1/offers/active?platform=${device.platform}`),
  offerShown: (id: string) =>
    apiClient.request<void>(`/v1/offers/${id}/shown`, { method: 'POST', body: {} }),
  claimOffer: (id: string) =>
    apiClient.request<{ plan: string; days: number; expiresAt: string }>(`/v1/offers/${id}/claim`, {
      method: 'POST',
      body: {},
    }),
  // Notifications
  registerDevice: (body: Omit<RegisterDeviceBody, 'platform' | 'appVersion'>) =>
    apiClient.request<{ deviceId: string }>('/v1/notifications/devices', {
      method: 'POST',
      body: { ...body, platform: device.platform, appVersion: device.appVersion },
    }),
  unregisterDevice: (id: string) =>
    apiClient.request<void>(`/v1/notifications/devices/${id}`, { method: 'DELETE' }),
  inbox: () => apiClient.request<Inbox>('/v1/notifications/inbox'),
  markRead: (id: string) =>
    apiClient.request<void>(`/v1/notifications/${id}/read`, { method: 'POST', body: {} }),
  markOpened: (id: string) =>
    apiClient.request<void>(`/v1/notifications/${id}/opened`, { method: 'POST', body: {} }),
  markAllRead: () =>
    apiClient.request<void>('/v1/notifications/read-all', { method: 'POST', body: {} }),
  notificationPreferences: () =>
    apiClient.request<NotificationPreferences>('/v1/notifications/preferences'),
  updateNotificationPreferences: (body: UpdatePreferencesBody) =>
    apiClient.request<NotificationPreferences>('/v1/notifications/preferences', {
      method: 'PUT',
      body,
    }),
  // Support
  supportTickets: () =>
    apiClient.request<{ items: SupportTicketSummary[]; unread: number }>('/v1/support/tickets'),
  supportTicket: (id: string) => apiClient.request<SupportTicket>(`/v1/support/tickets/${id}`),
  createSupportTicket: (body: Omit<CreateSupportTicketBody, 'device'>) =>
    apiClient.request<SupportTicket>('/v1/support/tickets', {
      method: 'POST',
      body: {
        ...body,
        device: {
          platform: device.platform,
          appVersion: device.appVersion,
          osVersion: String(Platform.Version),
        },
      },
    }),
  replySupportTicket: (id: string, message: string) =>
    apiClient.request<SupportTicket>(`/v1/support/tickets/${id}/messages`, {
      method: 'POST',
      body: { message },
    }),
  resolveSupportTicket: (id: string) =>
    apiClient.request<SupportTicket>(`/v1/support/tickets/${id}/resolve`, {
      method: 'POST',
      body: {},
    }),
  lookupWord: (word: string) =>
    apiClient.request<WordInfo>('/v1/words/lookup', { method: 'POST', body: { word } }),
  saveWord: (body: SaveWordBody) =>
    apiClient.request<void>('/v1/words/save', { method: 'POST', body }),
  cancelFeedback: (body: CancelFeedbackBody) =>
    apiClient.request<void>('/v1/billing/cancel-feedback', { method: 'POST', body }),
  /** Emails the learner a copy of all their data (to the account's address only). */
  exportData: () =>
    apiClient.request<{ sentTo: string }>('/v1/me/export', { method: 'POST', body: {} }),
  deleteAccount: () =>
    apiClient.request<{ deletionScheduled: true; graceDays: number }>('/v1/me', {
      method: 'DELETE',
    }),
};
