import type { NavigatorScreenParams } from '@react-navigation/native';

export type OnboardingStackParams = {
  Welcome: undefined;
  NativeLanguage: undefined;
  Age: undefined;
  Goal: undefined;
  DailyGoal: undefined;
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
  Conversation: { scenarioId: string };
  Feedback: { sessionId: string; scenarioId: string };
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends RootStackParams {}
  }
}
