import { StackActions, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { COACH_PROFILES, findScenario, scenarioForCoach } from '@voxa/shared';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, useReducedMotion } from 'react-native-reanimated';
import { Button } from '../../components/Button';
import { CoachOrb } from '../../components/CoachOrb';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { useSession } from '../../stores/session';
import { radii, spacing, useTheme } from '../../theme';

/** Before a conversation: what it is, what to try saying, and who you'll talk with. */
export function ScenarioDetailScreen() {
  const { params } = useRoute<RouteProp<RootStackParams, 'ScenarioDetail'>>();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const coach = useSession((s) => s.me?.profile.coach ?? 'maya');
  const found = findScenario(params.scenarioId);
  if (!found) return null;
  const scenario = scenarioForCoach(found, COACH_PROFILES[coach].name);
  const level =
    scenario.minLevel === scenario.maxLevel
      ? scenario.minLevel
      : `${scenario.minLevel}–${scenario.maxLevel}`;
  const start = () =>
    navigation.dispatch(StackActions.replace('Conversation', { scenarioId: scenario.id }));

  return (
    <Screen footer={<Button label={en.scenario.start} onPress={start} testID="scenario-start" />}>
      <Text variant="label" tone="primary">
        {en.scenario.meta(level, scenario.targetMinutes)}
      </Text>
      <Text variant="h1">{scenario.title}</Text>
      <Text tone="muted">{scenario.subtitle}</Text>

      <View style={[styles.card, { backgroundColor: colors.primarySoft }]}>
        <Text variant="label" tone="primary">
          {en.scenario.task}
        </Text>
        <Text>{scenario.learnerTask}</Text>
      </View>

      <Text variant="h2">{en.scenario.phrases}</Text>
      <View style={{ gap: spacing.xs }}>
        {scenario.phrases.map((p, i) => (
          <Animated.View
            key={p}
            entering={reduced ? undefined : FadeInUp.delay(i * 70)}
            style={[styles.phrase, { backgroundColor: colors.surface, borderColor: colors.line }]}
          >
            <Text>“{p}”</Text>
          </Animated.View>
        ))}
      </View>
      <Text variant="small" tone="muted">
        {en.scenario.notScript}
      </Text>

      <Text variant="h2">{en.scenario.with}</Text>
      <View
        style={[styles.partner, { backgroundColor: colors.surface, borderColor: colors.line }]}
        accessible
        accessibilityLabel={`${scenario.partner.name}. ${scenario.partner.about}.`}
      >
        <CoachOrb size={44} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">
            {scenario.id === 'first_chat' ? COACH_PROFILES[coach].name : scenario.partner.name}
          </Text>
          <Text variant="small" tone="muted">
            {scenario.id === 'first_chat' ? COACH_PROFILES[coach].mood : scenario.partner.about}
          </Text>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.lg, padding: spacing.md, gap: spacing.xxs },
  phrase: { borderWidth: 1, borderRadius: radii.md, padding: spacing.sm },
  partner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.md,
  },
});
