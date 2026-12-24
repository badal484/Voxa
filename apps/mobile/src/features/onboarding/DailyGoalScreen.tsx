import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { DAILY_MINUTES } from '@voxa/shared';
import { View } from 'react-native';
import { Button } from '../../components/Button';
import { OptionCard } from '../../components/OptionCard';
import { Screen } from '../../components/Screen';
import { StepHeader } from '../../components/StepHeader';
import { Text } from '../../components/Text';
import { DAILY_LABELS, en } from '../../i18n/en';
import type { OnboardingStackParams } from '../../navigation/types';
import { useOnboarding } from '../../stores/onboarding';

type Props = NativeStackScreenProps<OnboardingStackParams, 'DailyGoal'>;

export function DailyGoalScreen({ navigation }: Props) {
  const minutes = useOnboarding((s) => s.dailyMinutes);
  const set = useOnboarding((s) => s.set);

  const next = () => navigation.navigate('Coach');

  return (
    <Screen footer={<Button label={en.common.continue} disabled={!minutes} onPress={next} />}>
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
    </Screen>
  );
}
