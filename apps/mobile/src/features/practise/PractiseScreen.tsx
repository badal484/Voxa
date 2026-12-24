import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { findScenario, scenariosForGoal, type Goal, type Scenario } from '@voxa/shared';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { useSession } from '../../stores/session';
import { radii, spacing, useTheme } from '../../theme';

export function ScenarioCard({ scenario, onPress }: { scenario: Scenario; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${scenario.title}. ${scenario.subtitle}. ${scenario.targetMinutes} ${en.practise.minutes}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.line, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
        <Svg
          width={22}
          height={22}
          viewBox="0 0 24 24"
          fill="none"
          stroke={colors.primary}
          strokeWidth={2}
        >
          <Path d="M4 5h16v11H8l-4 4z" strokeLinejoin="round" />
        </Svg>
      </View>
      <View style={styles.cardText}>
        <Text variant="bodyStrong">{scenario.title}</Text>
        <Text variant="small" tone="muted">
          {scenario.subtitle}
        </Text>
      </View>
      <Text variant="caption" tone="subtle">
        {scenario.targetMinutes} {en.practise.minutes}
      </Text>
    </Pressable>
  );
}

export function PractiseScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const goal = useSession((s) => s.me?.profile.goal) as Goal | null | undefined;
  const all = scenariosForGoal(goal);
  const forYou = all.filter(
    (s) => goal && s.goals.length < 6 && (s.goals as readonly string[]).includes(goal),
  );
  const more = all.filter((s) => !forYou.includes(s));
  const history = useQuery({ queryKey: ['conversations'], queryFn: api.conversations });
  const recent = (history.data?.items ?? []).filter((c) => c.status === 'completed').slice(0, 5);

  const open = (scenarioId: string) => navigation.navigate('ScenarioDetail', { scenarioId });

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <Text variant="h1">{en.practise.title}</Text>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel={en.search.open}
          onPress={() => navigation.navigate('Search')}
          hitSlop={12}
          testID="practise-search"
        >
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={colors.text}
            strokeWidth={2}
          >
            <Path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" strokeLinecap="round" />
          </Svg>
        </Pressable>
      </View>
      <Text tone="muted">{en.practise.subtitle}</Text>
      {forYou.length > 0 ? (
        <>
          <Text variant="label" tone="primary">
            {en.practise.forYou}
          </Text>
          {forYou.map((s) => (
            <ScenarioCard key={s.id} scenario={s} onPress={() => open(s.id)} />
          ))}
          <Text variant="label" tone="subtle">
            {en.practise.more}
          </Text>
        </>
      ) : null}
      {more.map((s) => (
        <ScenarioCard key={s.id} scenario={s} onPress={() => open(s.id)} />
      ))}
      {recent.length > 0 ? (
        <>
          <Text variant="label" tone="subtle">
            {en.practise.recent}
          </Text>
          {recent.map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              accessibilityLabel={`${findScenario(c.scenarioId)?.title ?? c.scenarioId}, ${en.practise.viewFeedback}`}
              onPress={() =>
                navigation.navigate('Feedback', { sessionId: c.id, scenarioId: c.scenarioId })
              }
              style={styles.recent}
            >
              <Text style={styles.cardText}>
                {findScenario(c.scenarioId)?.title ?? c.scenarioId}
              </Text>
              <Text variant="small" tone="primary">
                {en.practise.viewFeedback}
              </Text>
            </Pressable>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.md,
    minHeight: 72,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { flex: 1, gap: 2 },
  recent: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
});
