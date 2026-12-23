import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { GOALS } from '@voxa/shared';
import { View } from 'react-native';
import { Button } from '../../components/Button';
import { OptionCard } from '../../components/OptionCard';
import { Screen } from '../../components/Screen';
import { StepHeader } from '../../components/StepHeader';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { en, GOAL_LABELS } from '../../i18n/en';
import type { OnboardingStackParams } from '../../navigation/types';
import { useOnboarding } from '../../stores/onboarding';

type Props = NativeStackScreenProps<OnboardingStackParams, 'Goal'>;

export function GoalScreen({ navigation }: Props) {
  const goal = useOnboarding((s) => s.goal);
  const jobTitle = useOnboarding((s) => s.jobTitle);
  const set = useOnboarding((s) => s.set);
  const asksJob = goal === 'job_interview' || goal === 'work';

  return (
    <Screen
      footer={
        <Button
          label={en.common.continue}
          disabled={!goal}
          onPress={() => navigation.navigate('DailyGoal')}
        />
      }
    >
      <StepHeader step={3} />
      <Text variant="h1">{en.goal.title}</Text>
      <Text tone="muted">{en.goal.subtitle}</Text>
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {GOALS.map((g) => (
          <OptionCard
            key={g}
            testID={`goal-${g}`}
            title={GOAL_LABELS[g]?.title ?? g}
            subtitle={GOAL_LABELS[g]?.sub}
            selected={goal === g}
            onPress={() => set({ goal: g })}
          />
        ))}
      </View>
      {asksJob ? (
        <TextField
          label={en.goal.jobLabel}
          placeholder={en.goal.jobPlaceholder}
          value={jobTitle}
          maxLength={80}
          onChangeText={(t) => set({ jobTitle: t })}
        />
      ) : null}
    </Screen>
  );
}
