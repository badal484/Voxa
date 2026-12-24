import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { findLanguage, findScenario, type Correction } from '@voxa/shared';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { VoiceOrb } from '../../components/VoiceOrb';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { pushPermission, pushPromptSeen } from '../../services/push';
import { useSession } from '../../stores/session';
import { radii, spacing, useTheme } from '../../theme';
import { hasSeen, markSeen } from '../../services/storage/seen';
import { milestoneFor } from '../celebrate/milestones';
import { TappableText } from '../words/TappableText';
import { isFeedbackSettled } from './helpers';

type Props = NativeStackScreenProps<RootStackParams, 'Feedback'>;

const SLOW_AFTER_MS = 90_000;

export function FeedbackScreen({ route, navigation }: Props) {
  const { sessionId, scenarioId } = route.params;
  const { colors } = useTheme();
  const native = useSession((s) => s.me?.profile.nativeLanguage);
  const language = native ? findLanguage(native) : undefined;
  const [slow, setSlow] = useState(false);

  const { data } = useQuery({
    queryKey: ['conversation', sessionId],
    queryFn: () => api.conversation(sessionId),
    // Poll while the coach saves the call and Claude reviews it.
    refetchInterval: (q) => (isFeedbackSettled(q.state.data) ? false : 2500),
  });

  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(t);
  }, []);

  const settled = isFeedbackSettled(data);
  // The streak now includes this conversation.
  const qc = useQueryClient();
  useEffect(() => {
    if (settled) void qc.invalidateQueries({ queryKey: ['today'] });
  }, [qc, settled]);
  const streak = useQuery({ queryKey: ['today'], queryFn: api.today, enabled: settled }).data
    ?.streak;
  const milestone = streak?.practisedToday ? milestoneFor(streak.days) : null;

  // A streak milestone gets a celebration first (once); after the first conversation, offer
  // reminders once (our explanation, then the system prompt).
  const close = async () => {
    const key = milestone ? `milestone:streak:${milestone}` : null;
    if (key && !hasSeen(key)) {
      markSeen(key);
      navigation.replace('Celebrate', { streak: milestone! });
    } else if (
      !pushPromptSeen() &&
      (await pushPermission().catch(() => 'denied')) === 'undetermined'
    ) {
      navigation.replace('PushPrompt');
    } else {
      navigation.goBack();
    }
  };
  const again = () => navigation.replace('Conversation', { scenarioId });

  if (!settled) {
    return (
      <Screen scroll={false} style={styles.center}>
        <VoiceOrb mode="thinking" size={130} />
        <Text variant="h2" center>
          {en.feedback.analysing}
        </Text>
        <Text tone="muted" center>
          {slow ? en.feedback.slow : en.feedback.analysingSub}
        </Text>
        {slow ? <Button kind="ghost" label={en.conversation.close} onPress={close} /> : null}
      </Screen>
    );
  }

  const stats = data?.stats;
  const minutes = data?.durationSeconds ? Math.max(1, Math.round(data.durationSeconds / 60)) : 0;

  return (
    <Screen
      footer={
        <>
          {data?.feedbackStatus === 'ready' && data.corrections.length > 0 ? (
            <Button
              label={en.feedback.reviewFixes(data.corrections.length)}
              onPress={() => {
                navigation.goBack();
                navigation.navigate('Main', { screen: 'Notebook' });
              }}
            />
          ) : null}
          <Button
            kind={
              data?.feedbackStatus === 'ready' && data.corrections.length > 0
                ? 'secondary'
                : 'primary'
            }
            label={en.feedback.again}
            onPress={again}
          />
          <Button kind="ghost" label={en.feedback.done} onPress={close} />
          <Button
            kind="ghost"
            label={en.support.reportProblem}
            onPress={() =>
              navigation.navigate('ContactSupport', { category: 'report_reply', sessionId })
            }
            testID="feedback-report"
          />
        </>
      }
    >
      <Text variant="label" tone="primary">
        {findScenario(scenarioId)?.title ?? ''}
      </Text>
      <Text variant="h1">{en.feedback.title}</Text>
      {streak?.practisedToday && streak.days > 0 ? (
        <View
          style={[styles.streakBar, { backgroundColor: colors.warningBg }]}
          accessibilityLabel={en.feedback.streakA11y(streak.days)}
        >
          <Text variant="bodyStrong">🔥 {en.feedback.streakDone(streak.days)}</Text>
        </View>
      ) : null}

      {stats ? (
        <View style={styles.stats}>
          <Stat label={en.feedback.minutes} value={String(minutes)} />
          <Stat label={en.feedback.words} value={String(stats.learnerWords)} />
          {stats.talkShare != null ? (
            <Stat label={en.feedback.talked} value={`${stats.talkShare}%`} />
          ) : (
            <Stat
              label={en.feedback.pace}
              value={stats.wordsPerMinute ? String(stats.wordsPerMinute) : '—'}
            />
          )}
        </View>
      ) : null}

      {data?.feedbackStatus === 'ready' ? (
        <>
          {data.praise ? (
            <View style={[styles.card, { backgroundColor: colors.successBg }]}>
              <Text variant="label" tone="success">
                {en.feedback.wellDone}
              </Text>
              <Text>{data.praise}</Text>
            </View>
          ) : null}
          <Text variant="h2">{en.feedback.fixes}</Text>
          {data.corrections.length === 0 ? <Text tone="muted">{en.feedback.noFixes}</Text> : null}
          {data.corrections.map((c) => (
            <CorrectionCard key={c.id} correction={c} languageName={language?.native} />
          ))}
          {data.corrections.length > 0 ? (
            <Text variant="small" tone="muted">
              {en.feedback.savedToNotebook}
            </Text>
          ) : null}
        </>
      ) : data?.feedbackStatus === 'skipped' ? (
        <Message title={en.feedback.skippedTitle} body={en.feedback.skippedBody} />
      ) : (
        <Message title={en.feedback.failedTitle} body={en.feedback.failedBody} />
      )}

      {data?.status === 'completed' ? <ConfidenceRating sessionId={sessionId} /> : null}
    </Screen>
  );
}

/** "How confident did you feel?" (1–5): progress shows confidence growing over time. */
function ConfidenceRating({ sessionId }: { sessionId: string }) {
  const { colors } = useTheme();
  const [chosen, setChosen] = useState<number | null>(null);
  const rate = useMutation({
    mutationFn: (confidence: number) => api.rateConversation(sessionId, confidence),
  });
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1 },
      ]}
    >
      <Text variant="bodyStrong">{en.feedback.confidenceTitle}</Text>
      <View style={styles.scale} accessibilityRole="radiogroup">
        {en.feedback.confidenceLabels.map((label, i) => {
          const value = i + 1;
          const selected = chosen === value;
          return (
            <Pressable
              key={label}
              testID={`confidence-${value}`}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: selected }}
              onPress={() => {
                setChosen(value);
                rate.mutate(value);
              }}
              style={[
                styles.dot,
                {
                  backgroundColor: selected ? colors.primary : colors.primarySoft,
                },
              ]}
            >
              <Text variant="bodyStrong" tone={selected ? 'onPrimary' : 'primary'}>
                {value}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.scaleLabels}>
        <Text variant="caption" tone="subtle">
          {en.feedback.confidenceLabels[0]}
        </Text>
        <Text variant="caption" tone="subtle">
          {en.feedback.confidenceLabels[4]}
        </Text>
      </View>
      {rate.isSuccess ? (
        <Text variant="small" tone="success">
          {en.feedback.confidenceThanks}
        </Text>
      ) : null}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <Text variant="h2">{value}</Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}

function Message({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.message}>
      <VoiceOrb mode="idle" size={90} />
      <Text variant="h2" center>
        {title}
      </Text>
      <Text tone="muted" center>
        {body}
      </Text>
    </View>
  );
}

export function CorrectionCard({
  correction,
  languageName,
}: {
  correction: Correction;
  languageName?: string;
}) {
  const { colors } = useTheme();
  const [native, setNative] = useState(false);
  const canToggle = !!correction.explanationNative && !!languageName;
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1 },
      ]}
    >
      <View
        style={[styles.line, { backgroundColor: colors.warningBg }]}
        accessible
        accessibilityLabel={`${en.feedback.youSaid}: ${correction.original}.`}
      >
        <Text variant="caption" tone="warning">
          {en.feedback.youSaid}
        </Text>
        <Text>{correction.original}</Text>
      </View>
      <View style={[styles.line, { backgroundColor: colors.successBg }]}>
        <Text
          variant="caption"
          tone="success"
          accessibilityLabel={`${en.feedback.better}: ${correction.corrected}. ${en.word.tapHint}`}
        >
          {en.feedback.better}
        </Text>
        <TappableText variant="bodyStrong">{correction.corrected}</TappableText>
      </View>
      <Text tone="muted">
        {native && correction.explanationNative
          ? correction.explanationNative
          : correction.explanation}
      </Text>
      {canToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            native ? en.feedback.showEnglish : `${en.feedback.showNative} ${languageName}`
          }
          onPress={() => setNative((n) => !n)}
          hitSlop={8}
        >
          <Text variant="small" tone="primary">
            {native ? en.feedback.showEnglish : `${en.feedback.showNative} ${languageName}`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  streakBar: {
    alignSelf: 'flex-start',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  stat: {
    flexGrow: 1,
    flexBasis: 90,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.sm,
    alignItems: 'center',
  },
  card: { borderRadius: radii.xl, padding: spacing.md, gap: spacing.xs },
  line: { borderRadius: radii.md, padding: spacing.sm, gap: 2 },
  message: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  scale: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.xs },
  scaleLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  dot: {
    flex: 1,
    height: 48,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
