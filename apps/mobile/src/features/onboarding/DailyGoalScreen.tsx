import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { DAILY_MINUTES } from '@voxa/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '../../components/Button';
import { OptionCard } from '../../components/OptionCard';
import { Screen } from '../../components/Screen';
import { StepHeader } from '../../components/StepHeader';
import { Text } from '../../components/Text';
import { DAILY_LABELS, en } from '../../i18n/en';
import type { OnboardingStackParams } from '../../navigation/types';
import { friendlyMessage } from '../../services/api/errors';
import { useOnboarding } from '../../stores/onboarding';
import { useSession } from '../../stores/session';

type Props = NativeStackScreenProps<OnboardingStackParams, 'DailyGoal'>;

export function DailyGoalScreen({ navigation }: Props) {
  const minutes = useOnboarding((s) => s.dailyMinutes);
  const set = useOnboarding((s) => s.set);
  const signedIn = useSession((s) => s.status === 'signedIn');
  const finishOnboarding = useSession((s) => s.finishOnboarding);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function next() {
    if (!signedIn) return navigation.navigate('Email');
    // Already signed in (returning user who skipped onboarding): save answers now.
    setBusy(true);
    setError(null);
    try {
      await finishOnboarding();
    } catch (err) {
      setError(friendlyMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <Button label={en.common.continue} disabled={!minutes} loading={busy} onPress={next} />
      }
    >
      <StepHeader step={4} />
      <Text variant="h1">{en.daily.title}</Text>
      <Text tone="muted">{en.daily.subtitle}</Text>
      <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
        {DAILY_MINUTES.map((m) => (
          <OptionCard
            key={m}
            title={`${m} min`}
            subtitle={DAILY_LABELS[m]}
            selected={minutes === m}
            onPress={() => set({ dailyMinutes: m })}
          />
        ))}
      </View>
      {error ? (
        <Text tone="warning" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </Screen>
  );
}
