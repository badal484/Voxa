import { syncReminders } from '../../services/reminders';
import { hasSeen, markSeen } from '../../services/storage/seen';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { findScenario, type TodayPlan } from '@voxa/shared';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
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

function Bell({ unread }: { unread: number }) {
  const { colors } = useTheme();
  const navigation = useNavigation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `${en.inbox.open}, ${unread} unread` : en.inbox.open}
      hitSlop={8}
      onPress={() => navigation.navigate('Inbox')}
      style={[styles.bell, { backgroundColor: colors.surface, borderColor: colors.line }]}
    >
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Path
          d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4a2 2 0 0 0 4 0"
          stroke={colors.text}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
      {unread > 0 ? <View style={[styles.unread, { backgroundColor: colors.learner }]} /> : null}
    </Pressable>
  );
}

/** Free learners see how much practice is left today; paid ones see nothing extra. */
export function allowanceLine(
  e: { plan: string; usage: { remainingMinutes: number } } | undefined,
) {
  if (!e || e.plan !== 'free') return null;
  return en.plan.minutesLeft(Math.floor(e.usage.remainingMinutes));
}

export function HomeScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const p = useSession((s) => s.me?.profile);
  const consent = useSession((s) => s.me?.parentalConsent?.status);
  const {
    data: plan,
    error,
    refetch,
    isLoading,
  } = useQuery({
    queryKey: ['today'],
    queryFn: api.today,
  });
  const { data: prefs } = useQuery({
    queryKey: ['notification-prefs'],
    queryFn: api.notificationPreferences,
  });

  // Book the coming week's reminders on the phone (skipping today once practised).
  const practisedToday = plan?.streak?.practisedToday;
  useEffect(() => {
    if (prefs && practisedToday !== undefined) void syncReminders(prefs, practisedToday);
  }, [prefs, practisedToday]);

  // A saved or lost streak gets its own moment, once per event.
  // `streak` can be missing from a plan cached by an older app version.
  const event = plan?.streak?.event;
  useEffect(() => {
    if (!plan || !event || hasSeen(event.id)) return;
    markSeen(event.id);
    navigation.navigate('StreakEvent', { streak: plan.streak });
  }, [event, navigation, plan]);

  const start = () => {
    if (!plan) return;
    const a = plan.action;
    if (a.kind === 'conversation')
      navigation.navigate('Conversation', { scenarioId: a.scenarioId });
    else navigation.navigate('PlacementIntro', { kind: a.kind });
  };
  const hero = plan ? heroFor(plan) : null;
  const inbox = useQuery({ queryKey: ['inbox'], queryFn: api.inbox, staleTime: 60_000 });
  const billing = useQuery({ queryKey: ['billing'], queryFn: api.billing });
  const offer = useQuery({ queryKey: ['offer'], queryFn: api.activeOffer, staleTime: 5 * 60_000 })
    .data?.offer;
  const allowance = allowanceLine(billing.data);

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
        <Bell unread={inbox.data?.unread ?? 0} />
      </View>

      {consent === 'needed' || consent === 'pending' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={en.consent.homeTitle}
          onPress={() => navigation.navigate('ParentConsent')}
          testID="home-consent"
        >
          <Card style={{ borderColor: colors.primary }}>
            <Text variant="bodyStrong">{en.consent.homeTitle}</Text>
            <Text variant="small" tone="muted">
              {consent === 'pending' ? en.consent.homeWaiting : en.consent.homeBody}
            </Text>
          </Card>
        </Pressable>
      ) : null}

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
            {plan?.action.kind === 'conversation' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={en.textChat.cantTalk}
                testID="today-type"
                onPress={() => {
                  const a = plan.action;
                  if (a.kind === 'conversation')
                    navigation.navigate('TextChat', { scenarioId: a.scenarioId });
                }}
              >
                <Text variant="small" tone="onPrimary" center style={styles.soft}>
                  {en.textChat.cantTalk}
                </Text>
              </Pressable>
            ) : null}
            {allowance ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${allowance}. ${en.plan.upgrade}`}
                onPress={() => navigation.navigate('Paywall', { reason: 'upgrade' })}
              >
                <Text variant="caption" tone="onPrimary" center style={styles.soft}>
                  {allowance} · {en.plan.upgrade}
                </Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
      </View>

      {offer ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${en.offer.banner}: ${offer.title}, ${offer.label}`}
          onPress={() => navigation.navigate('Paywall', { reason: 'offer' })}
          style={[styles.offer, { backgroundColor: colors.learner }]}
          testID="home-offer"
        >
          <View style={{ flex: 1 }}>
            <Text variant="label" style={{ color: colors.onLearner }}>
              {en.offer.banner}
            </Text>
            <Text variant="bodyStrong" style={{ color: colors.onLearner }}>
              {offer.label}
            </Text>
          </View>
          <Text variant="bodyStrong" style={{ color: colors.onLearner }}>
            {en.offer.see} ›
          </Text>
        </Pressable>
      ) : null}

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
  bell: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unread: { position: 'absolute', top: 8, right: 9, width: 9, height: 9, borderRadius: radii.pill },
  offer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radii.xl,
    padding: spacing.md,
  },
});
