import type {
  AssessmentDetail,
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
  deleteAccount: () =>
    apiClient.request<{ deletionScheduled: true; graceDays: number }>('/v1/me', {
      method: 'DELETE',
    }),
};
