import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { findScenario, type TodayPlan } from '@voxa/shared';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { CoachOrb } from '../../components/CoachOrb';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { useSession } from '../../stores/session';
import { radii, spacing, useTheme } from '../../theme';

/** What the hero card says and does for today's recommended action. */
export function heroFor(plan: TodayPlan): { title: string; sub: string; cta: string } {
  switch (plan.action.kind) {
    case 'placement':
      return { title: en.home.findLevel, sub: en.home.findLevelSub, cta: en.home.startTest };
    case 'checkin':
      return { title: en.home.checkin, sub: en.home.checkinSub, cta: en.home.startTest };
    case 'conversation':
      return {
        title: findScenario(plan.action.scenarioId)?.title ?? en.home.firstChat,
        sub: plan.reason,
        cta: en.home.start,
      };
  }
}

export function HomeScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const p = useSession((s) => s.me?.profile);
  const {
    data: plan,
    error,
    refetch,
    isLoading,
  } = useQuery({
    queryKey: ['today'],
    queryFn: api.today,
  });

  const start = () => {
    if (!plan) return;
    const a = plan.action;
    if (a.kind === 'conversation')
      navigation.navigate('Conversation', { scenarioId: a.scenarioId });
    else navigation.navigate('PlacementIntro', { kind: a.kind });
  };
  const hero = plan ? heroFor(plan) : null;

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <CoachOrb size={44} />
        <View style={{ flex: 1 }}>
          <Text variant="small" tone="subtle">
            {en.home.greeting}
          </Text>
          <Text variant="h2">{p?.displayName ?? ''}</Text>
        </View>
        {plan && plan.streakDays > 0 ? (
          <View
            style={[styles.streak, { backgroundColor: colors.warningBg }]}
            accessible
            accessibilityLabel={`${plan.streakDays} ${en.home.streak}`}
          >
            <Text variant="bodyStrong" tone="warning">
              🔥 {plan.streakDays}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.hero, { backgroundColor: colors.primary }]}>
        <Text variant="caption" tone="onPrimary" style={styles.soft}>
          {en.home.today} · {p?.dailyMinutes ?? 15} min
        </Text>
        {isLoading ? <ActivityIndicator color={colors.onPrimary} /> : null}
        {error ? (
          <>
            <Text tone="onPrimary">{en.home.loadFailed}</Text>
            <Button kind="secondary" label={en.common.retry} onPress={() => void refetch()} />
          </>
        ) : null}
        {hero ? (
          <>
            <Text variant="h1" tone="onPrimary">
              {hero.title}
            </Text>
            <Text variant="small" tone="onPrimary" style={styles.soft}>
              {hero.sub}
            </Text>
            {plan && plan.focus.length > 0 ? (
              <View style={styles.chips} accessibilityLabel={en.home.focus}>
                {plan.focus.map((f) => (
                  <View key={f.id} style={[styles.chip, { borderColor: colors.onPrimary }]}>
                    <Text variant="caption" tone="onPrimary">
                      {f.title}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            <Button
              kind="coral"
              label={hero.cta}
              onPress={start}
              style={{ marginTop: spacing.xs }}
              testID="today-start"
            />
          </>
        ) : null}
      </View>

      {plan ? (
        <Card>
          <View style={styles.reviewRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{en.home.reviewTitle}</Text>
              <Text variant="small" tone="muted">
                {plan.reviewDue > 0 ? en.home.reviewSub : en.home.reviewNone}
              </Text>
            </View>
            {plan.reviewDue > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${en.home.review}, ${plan.reviewDue}`}
                onPress={() => navigation.navigate('Main', { screen: 'Notebook' })}
                style={[styles.badge, { backgroundColor: colors.primarySoft }]}
              >
                <Text variant="bodyStrong" tone="primary">
                  {en.home.review} · {plan.reviewDue}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </Card>
      ) : null}

      <View style={styles.row}>
        <Card style={styles.stat}>
          <Text variant="caption" tone="subtle">
            {en.home.level}
          </Text>
          <Text variant="h1">{p?.cefrLevel ?? '—'}</Text>
          <Text variant="caption" tone="muted">
            {p?.score != null ? `${en.home.score} ${p.score}` : en.home.noScore}
          </Text>
        </Card>
        <Card style={styles.stat}>
          <Text variant="caption" tone="subtle">
            {en.home.streak}
          </Text>
          <Text variant="h1">{plan?.streakDays ?? 0}</Text>
        </Card>
      </View>

      {plan && plan.alternatives.length > 0 ? (
        <>
          <Text variant="label" tone="subtle">
            {en.home.other}
          </Text>
          {plan.alternatives.map((id) => {
            const s = findScenario(id);
            if (!s) return null;
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={s.title}
                onPress={() => navigation.navigate('Conversation', { scenarioId: id })}
              >
                <Card>
                  <Text variant="bodyStrong">{s.title}</Text>
                  <Text variant="small" tone="muted">
                    {s.subtitle}
                  </Text>
                </Card>
              </Pressable>
            );
          })}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  streak: { borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xxs },
  hero: { borderRadius: radii.xxl, padding: spacing.lg, gap: spacing.xs },
  soft: { opacity: 0.85 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xxs },
  chip: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  reviewRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: { borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, gap: 4 },
});
