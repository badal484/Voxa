import { StackActions, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import type { TodayPlan } from '@voxa/shared';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { useSession } from '../../stores/session';
import { radii, spacing, useTheme, useLayout } from '../../theme';

/** Today's suggested practice, started from a full-screen moment. */
function useStartToday() {
  const navigation = useNavigation();
  const plan = useQuery({ queryKey: ['today'], queryFn: api.today }).data;
  return (p: TodayPlan | undefined = plan) => {
    const a = p?.action;
    if (a?.kind === 'conversation')
      navigation.dispatch(StackActions.replace('Conversation', { scenarioId: a.scenarioId }));
    else if (a) navigation.dispatch(StackActions.replace('PlacementIntro', { kind: a.kind }));
    else navigation.goBack();
  };
}

/** Shown once, from Home: a freeze saved the streak, or the learner is back after it ended. */
export function StreakEventScreen() {
  const { params } = useRoute<RouteProp<RootStackParams, 'StreakEvent'>>();
  return params.streak.event?.type === 'lost' ? (
    <WelcomeBack previous={params.streak.event.previous} daysAway={params.streak.event.daysAway} />
  ) : (
    <StreakSaved />
  );
}

function StreakSaved() {
  const { params } = useRoute<RouteProp<RootStackParams, 'StreakEvent'>>();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const navigation = useNavigation();
  const start = useStartToday();
  const s = params.streak;
  const days = s.event?.type === 'frozen' ? s.event.days : 1;
  const badge = useLayout().scale(112);
  return (
    <Screen>
      <View style={styles.body}>
        <Animated.View
          entering={reduced ? undefined : ZoomIn.springify()}
          style={[
            styles.badge,
            { backgroundColor: colors.primarySoft, width: badge, height: badge },
          ]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text variant="display">🧊</Text>
        </Animated.View>
        <Text variant="h1" center>
          {en.streak.savedTitle}
        </Text>
        <Text tone="muted" center>
          {en.streak.savedBody(days, s.days)}
        </Text>
        <Animated.View
          entering={reduced ? undefined : FadeIn.delay(200)}
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}
        >
          <Text variant="label" tone="subtle">
            {en.streak.freezesLeft}
          </Text>
          <View
            style={styles.dots}
            accessibilityLabel={en.streak.freezesA11y(s.freezesLeft, s.freezesPerMonth)}
          >
            {Array.from({ length: s.freezesPerMonth }, (_, i) => (
              <View
                key={i}
                style={[
                  styles.dot,
                  { backgroundColor: i < s.freezesLeft ? colors.primary : colors.line },
                ]}
              />
            ))}
          </View>
          <Text variant="small" tone="muted">
            {en.streak.refill(s.freezesPerMonth)}
          </Text>
        </Animated.View>
      </View>
      <View style={{ gap: spacing.xs }}>
        <Button label={en.streak.practiseNow} onPress={() => start()} />
        <Button kind="ghost" label={en.common.notNow} onPress={() => navigation.goBack()} />
      </View>
    </Screen>
  );
}

function WelcomeBack({ previous, daysAway }: { previous: number; daysAway: number }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const navigation = useNavigation();
  const start = useStartToday();
  const name = useSession((s) => s.me?.profile.displayName);
  const progress = useQuery({ queryKey: ['progress'], queryFn: api.progress }).data;
  const facts = [
    progress?.score != null ? en.streak.score(progress.score, progress.cefrLevel ?? '') : null,
    progress && progress.mistakesBeaten > 0 ? en.streak.beaten(progress.mistakesBeaten) : null,
    en.streak.best(Math.max(previous, progress?.streak.best ?? 0)),
  ].filter((f): f is string => !!f);
  return (
    <Screen>
      <View style={styles.body}>
        <Text variant="display" accessibilityElementsHidden importantForAccessibility="no">
          👋
        </Text>
        <Text variant="h1" center>
          {en.streak.welcomeTitle(name)}
        </Text>
        <Text tone="muted" center>
          {en.streak.welcomeBody(daysAway)}
        </Text>
        <Animated.View
          entering={reduced ? undefined : FadeIn.delay(150)}
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}
        >
          <Text variant="label" tone="subtle">
            {en.streak.stillYours}
          </Text>
          {facts.map((f) => (
            <Text key={f}>✓ {f}</Text>
          ))}
        </Animated.View>
      </View>
      <View style={{ gap: spacing.xs }}>
        <Button label={en.streak.comeback} onPress={() => start()} />
        <Button kind="ghost" label={en.common.notNow} onPress={() => navigation.goBack()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  badge: {
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    alignSelf: 'stretch',
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.xs,
  },
  dots: { flexDirection: 'row', gap: spacing.xs },
  dot: { width: 28, height: 28, borderRadius: radii.pill },
});
