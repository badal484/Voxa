import { View } from 'react-native';
import { CoachOrb } from '../../components/CoachOrb';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';

/** Tabs that arrive in later phases (see docs/ROADMAP.md). */
export function ComingSoonScreen({ title, body }: { title: string; body: string }) {
  return (
    <Screen edges={['top']}>
      <Text variant="h1">{title}</Text>
      <View style={{ alignItems: 'center', gap: 16, paddingTop: 60 }}>
        <CoachOrb size={110} />
        <Text tone="muted" center>
          {body}
        </Text>
      </View>
    </Screen>
  );
}
