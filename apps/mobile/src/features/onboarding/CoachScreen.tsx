import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { COACH_PROFILES } from '@voxa/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StepHeader } from '../../components/StepHeader';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import type { OnboardingStackParams } from '../../navigation/types';
import { friendlyMessage } from '../../services/api/errors';
import { useOnboarding } from '../../stores/onboarding';
import { useSession } from '../../stores/session';
import { CoachPicker } from '../coach/CoachPicker';

type Props = NativeStackScreenProps<OnboardingStackParams, 'Coach'>;

/** Last onboarding step: who the learner will talk with. */
export function CoachScreen({ navigation }: Props) {
  const coach = useOnboarding((s) => s.coach ?? 'maya');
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
        <Button
          label={en.coachPick.start(COACH_PROFILES[coach].name)}
          loading={busy}
          onPress={next}
          testID="coach-start"
        />
      }
    >
      <StepHeader step={5} total={5} />
      <Text variant="h1">{en.coachPick.title}</Text>
      <Text tone="muted">{en.coachPick.subtitle}</Text>
      <CoachPicker value={coach} onChange={(c) => set({ coach: c })} />
      {error ? (
        <Text tone="warning" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </Screen>
  );
}
