import type { NavigatorScreenParams } from '@react-navigation/native';
import type { AssessmentKind, Streak, SupportCategory } from '@voxa/shared';

export type OnboardingStackParams = {
  Welcome: undefined;
  NativeLanguage: undefined;
  Age: undefined;
  Goal: undefined;
  DailyGoal: undefined;
  Coach: undefined;
  Email: undefined;
  Code: { email: string; resendAfterSeconds: number };
};

export type MainTabParams = {
  Today: undefined;
  Practise: undefined;
  Notebook: undefined;
  Progress: undefined;
  You: undefined;
};

export type RootStackParams = {
  Onboarding: NavigatorScreenParams<OnboardingStackParams>;
  Main: NavigatorScreenParams<MainTabParams>;
  /** A practice conversation, or (with `assessment`) a placement test or check-in. */
  Conversation: { scenarioId: string; assessment?: { kind: AssessmentKind; selfRating?: number } };
  Feedback: { sessionId: string; scenarioId: string };
  /** The same coach, typed: for when the learner can't speak right now. */
  TextChat: { scenarioId: string };
  PlacementIntro: { kind: AssessmentKind };
  AssessmentResult: { assessmentId: string };
  Memories: undefined;
  /** Plans. `limit`: today's free minutes are used up; `offer`: opened from an offer. */
  Paywall: { reason?: 'limit' | 'offer' | 'upgrade' };
  RedeemCode: undefined;
  Inbox: undefined;
  NotificationSettings: undefined;
  PushPrompt: undefined;
  Help: undefined;
  /** `sessionId`: the conversation a report or problem is about. */
  ContactSupport: { category?: SupportCategory; sessionId?: string };
  SupportRequests: undefined;
  SupportTicket: { ticketId: string };
  /** A freeze saved the streak, or the learner is back after it ended (shown once). */
  StreakEvent: { streak: Streak };
  /** A streak milestone. */
  Celebrate: { streak: number };
  PurchaseSuccess: undefined;
  /** Manage or cancel the plan; shows the payment problem when there is one. */
  Subscription: undefined;
  ChooseCoach: undefined;
  ScenarioDetail: { scenarioId: string };
  Search: undefined;
  /** Tap a word. */
  Word: { word: string };
  /** Under 13: a parent says yes before the first conversation. */
  ParentConsent: undefined;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends RootStackParams {}
  }
}
