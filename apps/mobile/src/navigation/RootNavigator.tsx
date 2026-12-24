import { WordSheet } from '../features/words/WordSheet';
import { ScenarioDetailScreen } from '../features/scenario/ScenarioDetailScreen';
import { SearchScreen } from '../features/search/SearchScreen';
import { ChooseCoachScreen } from '../features/coach/ChooseCoachScreen';
import { ParentConsentScreen } from '../features/consent/ParentConsentScreen';
import { CoachScreen } from '../features/onboarding/CoachScreen';
import { PurchaseSuccessScreen } from '../features/subscription/PurchaseSuccessScreen';
import { SubscriptionScreen } from '../features/subscription/SubscriptionScreen';
import { CelebrateScreen } from '../features/celebrate/CelebrateScreen';
import { StreakEventScreen } from '../features/streak/StreakEventScreen';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AssessmentResultScreen } from '../features/assessment/AssessmentResultScreen';
import { PlacementIntroScreen } from '../features/assessment/PlacementIntroScreen';
import { CodeScreen } from '../features/auth/CodeScreen';
import { EmailScreen } from '../features/auth/EmailScreen';
import { ConversationScreen } from '../features/conversation/ConversationScreen';
import { FeedbackScreen } from '../features/conversation/FeedbackScreen';
import { MemoriesScreen } from '../features/memories/MemoriesScreen';
import { InboxScreen } from '../features/notifications/InboxScreen';
import { NotificationSettingsScreen } from '../features/notifications/NotificationSettingsScreen';
import { PushPromptScreen } from '../features/notifications/PushPromptScreen';
import { PaywallScreen } from '../features/paywall/PaywallScreen';
import { TextChatScreen } from '../features/conversation/TextChatScreen';
import { RedeemCodeScreen } from '../features/paywall/RedeemCodeScreen';
import { ContactSupportScreen } from '../features/support/ContactSupportScreen';
import { HelpScreen } from '../features/support/HelpScreen';
import { SupportRequestsScreen } from '../features/support/SupportRequestsScreen';
import { SupportTicketScreen } from '../features/support/SupportTicketScreen';
import { AgeScreen } from '../features/onboarding/AgeScreen';
import { DailyGoalScreen } from '../features/onboarding/DailyGoalScreen';
import { GoalScreen } from '../features/onboarding/GoalScreen';
import { NativeLanguageScreen } from '../features/onboarding/NativeLanguageScreen';
import { WelcomeScreen } from '../features/onboarding/WelcomeScreen';
import { useSession } from '../stores/session';
import { MainTabs } from './MainTabs';
import type { OnboardingStackParams, RootStackParams } from './types';

const Root = createNativeStackNavigator<RootStackParams>();
const Onboarding = createNativeStackNavigator<OnboardingStackParams>();

function OnboardingStack({ signedIn }: { signedIn: boolean }) {
  return (
    <Onboarding.Navigator
      initialRouteName={signedIn ? 'NativeLanguage' : 'Welcome'}
      screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
    >
      {!signedIn && <Onboarding.Screen name="Welcome" component={WelcomeScreen} />}
      <Onboarding.Screen name="NativeLanguage" component={NativeLanguageScreen} />
      <Onboarding.Screen name="Age" component={AgeScreen} />
      <Onboarding.Screen name="Goal" component={GoalScreen} />
      <Onboarding.Screen name="DailyGoal" component={DailyGoalScreen} />
      <Onboarding.Screen name="Coach" component={CoachScreen} />
      {!signedIn && <Onboarding.Screen name="Email" component={EmailScreen} />}
      {!signedIn && <Onboarding.Screen name="Code" component={CodeScreen} />}
    </Onboarding.Navigator>
  );
}

/**
 * Which part of the app to show is derived from session state alone, so signing in or out
 * anywhere (including a revoked token) moves the user to the right place automatically.
 */
export function RootNavigator() {
  const status = useSession((s) => s.status);
  const me = useSession((s) => s.me);
  const needsOnboarding =
    status !== 'signedIn' || (me !== null && !me.profile.onboardingCompletedAt);

  return (
    <Root.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
      {needsOnboarding ? (
        <Root.Screen name="Onboarding">
          {() => <OnboardingStack signedIn={status === 'signedIn'} />}
        </Root.Screen>
      ) : (
        <>
          <Root.Screen name="Main" component={MainTabs} />
          <Root.Screen
            name="Conversation"
            component={ConversationScreen}
            options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }}
          />
          <Root.Screen
            name="TextChat"
            component={TextChatScreen}
            options={{
              presentation: 'fullScreenModal',
              animation: 'slide_from_bottom',
              gestureEnabled: false,
            }}
          />
          <Root.Screen
            name="PurchaseSuccess"
            component={PurchaseSuccessScreen}
            options={{ presentation: 'fullScreenModal', animation: 'fade' }}
          />
          <Root.Screen
            name="Word"
            component={WordSheet}
            options={{ presentation: 'formSheet', sheetAllowedDetents: [0.7, 1] }}
          />
          <Root.Screen
            name="ScenarioDetail"
            component={ScenarioDetailScreen}
            options={{ animation: 'slide_from_bottom' }}
          />
          <Root.Screen name="Search" component={SearchScreen} options={{ animation: 'fade' }} />
          <Root.Screen
            name="ChooseCoach"
            component={ChooseCoachScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Root.Screen
            name="ParentConsent"
            component={ParentConsentScreen}
            options={{ animation: 'slide_from_bottom' }}
          />
          <Root.Screen
            name="Subscription"
            component={SubscriptionScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Root.Screen
            name="Celebrate"
            component={CelebrateScreen}
            options={{ presentation: 'fullScreenModal', animation: 'fade' }}
          />
          <Root.Screen
            name="StreakEvent"
            component={StreakEventScreen}
            options={{ presentation: 'fullScreenModal', animation: 'fade' }}
          />
          <Root.Screen
            name="Feedback"
            component={FeedbackScreen}
            options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
          />
          <Root.Screen
            name="PlacementIntro"
            component={PlacementIntroScreen}
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
          <Root.Screen
            name="AssessmentResult"
            component={AssessmentResultScreen}
            options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
          />
          <Root.Screen
            name="Memories"
            component={MemoriesScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Root.Screen
            name="Paywall"
            component={PaywallScreen}
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
          <Root.Screen
            name="RedeemCode"
            component={RedeemCodeScreen}
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
          <Root.Screen
            name="Inbox"
            component={InboxScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Root.Screen
            name="NotificationSettings"
            component={NotificationSettingsScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Root.Screen
            name="Help"
            component={HelpScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Root.Screen
            name="ContactSupport"
            component={ContactSupportScreen}
            options={{ animation: 'slide_from_bottom' }}
          />
          <Root.Screen
            name="SupportRequests"
            component={SupportRequestsScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Root.Screen
            name="SupportTicket"
            component={SupportTicketScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Root.Screen
            name="PushPrompt"
            component={PushPromptScreen}
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
        </>
      )}
    </Root.Navigator>
  );
}
