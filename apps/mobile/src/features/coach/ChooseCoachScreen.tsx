import { useNavigation } from '@react-navigation/native';
import { useMutation } from '@tanstack/react-query';
import type { Coach } from '@voxa/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { useSession } from '../../stores/session';
import { CoachPicker } from './CoachPicker';

/** Change coach from Profile. Memory, notebook and progress stay the same. */
export function ChooseCoachScreen() {
  const navigation = useNavigation();
  const me = useSession((s) => s.me);
  const setMe = useSession((s) => s.setMe);
  const [coach, setCoach] = useState<Coach>(me?.profile.coach ?? 'maya');
  const save = useMutation({
    mutationFn: () => api.updateProfile({ coach }),
    onSuccess: (next) => {
      setMe(next);
      navigation.goBack();
    },
  });
  return (
    <Screen
      footer={
        <Button
          label={en.coachPick.save}
          loading={save.isPending}
          onPress={() => save.mutate()}
          testID="coach-save"
        />
      }
    >
      <Text variant="h1">{en.coachPick.title}</Text>
      <CoachPicker value={coach} onChange={setCoach} />
      {save.isError ? <Text tone="warning">{en.common.retry}</Text> : null}
    </Screen>
  );
}
