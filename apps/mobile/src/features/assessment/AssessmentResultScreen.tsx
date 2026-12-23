import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { SUB_SCORE_KEYS } from '@voxa/shared';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Bar } from '../../components/Bar';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ScoreRing } from '../../components/ScoreRing';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { VoiceOrb } from '../../components/VoiceOrb';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { useSession } from '../../stores/session';
import { spacing, useTheme } from '../../theme';
import { isAssessmentSettled } from '../conversation/helpers';

type Props = NativeStackScreenProps<RootStackParams, 'AssessmentResult'>;

/** After a placement test or check-in: score, likely range, strengths, focus and the plan. */
export function AssessmentResultScreen({ route, navigation }: Props) {
  const { assessmentId } = route.params;
  const { colors } = useTheme();
  const refreshMe = useSession((s) => s.refreshMe);
  const [slow, setSlow] = useState(false);
  const { data } = useQuery({
    queryKey: ['assessment', assessmentId],
    queryFn: () => api.assessment(assessmentId),
    // The coach may still be closing the test when this screen opens.
    refetchInterval: (q) => (isAssessmentSettled(q.state.data) ? false : 2000),
  });

  const settled = isAssessmentSettled(data);
  useEffect(() => {
    // The profile now carries the new level.
    if (settled) void refreshMe();
  }, [settled, refreshMe]);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 60_000);
    return () => clearTimeout(t);
  }, []);

  const close = () => navigation.goBack();

  if (!data || !settled) {
    return (
      <Screen scroll={false} style={styles.center}>
        <VoiceOrb mode="thinking" size={130} />
        <Text variant="h2" center>
          {en.assessment.preparing}
        </Text>
        <Text tone="muted" center>
          {slow ? en.feedback.slow : en.assessment.preparingSub}
        </Text>
        {slow ? <Button kind="ghost" label={en.conversation.close} onPress={close} /> : null}
      </Screen>
    );
  }

  if (data.status === 'abandoned' || data.score === null) {
    return (
      <Screen
        scroll={false}
        style={styles.center}
        footer={
          <>
            <Button
              label={en.assessment.tryAgain}
              onPress={() => navigation.replace('PlacementIntro', { kind: data.kind })}
            />
            <Button kind="ghost" label={en.conversation.close} onPress={close} />
          </>
        }
      >
        <VoiceOrb mode="idle" size={110} />
        <Text variant="h2" center>
          {en.assessment.abandonedTitle}
        </Text>
        <Text tone="muted" center>
          {en.assessment.abandonedBody}
        </Text>
      </Screen>
    );
  }

  const change = data.previousScore !== null ? data.score - data.previousScore : null;

  return (
    <Screen
      footer={<Button label={en.assessment.continue} onPress={close} testID="result-continue" />}
    >
      <Text variant="label" tone="primary" center>
        {data.kind === 'checkin' ? en.assessment.checkinTitle : en.assessment.title}
      </Text>

      {data.beginner ? (
        <View style={styles.hero}>
          <VoiceOrb mode="speaking" size={120} />
          <Text variant="h1" center>
            {en.assessment.beginnerTitle}
          </Text>
          <Text tone="muted" center>
            {en.assessment.beginnerBody}
          </Text>
        </View>
      ) : (
        <View style={styles.hero}>
          <ScoreRing score={data.score} label={data.cefrLevel ?? undefined} />
          {data.range ? (
            <Text tone="muted" center>
              {en.assessment.range} {data.range[0]} {en.assessment.and} {data.range[1]}
            </Text>
          ) : null}
          {change !== null ? (
            <Text variant="bodyStrong" tone={change >= 0 ? 'success' : 'warning'} center>
              {change >= 0 ? `+${change}` : change} {en.assessment.change}
            </Text>
          ) : null}
        </View>
      )}

      {data.subScores && !data.beginner ? (
        <Card>
          {SUB_SCORE_KEYS.map((k) => (
            <Bar key={k} label={en.assessment.subScores[k]} value={data.subScores?.[k] ?? null} />
          ))}
        </Card>
      ) : null}

      {data.strengths.length > 0 ? (
        <Card style={{ backgroundColor: colors.successBg, borderColor: colors.successBg }}>
          <Text variant="label" tone="success">
            {en.assessment.strengths}
          </Text>
          {data.strengths.map((s) => (
            <Text key={s}>{s}</Text>
          ))}
        </Card>
      ) : null}

      {data.focus.length > 0 ? (
        <Card>
          <Text variant="label" tone="primary">
            {en.assessment.focus}
          </Text>
          {data.focus.map((s) => (
            <Text key={s}>{s}</Text>
          ))}
        </Card>
      ) : null}

      {data.plan ? (
        <Card style={{ backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }}>
          <Text variant="label" tone="primary">
            {en.assessment.planTitle}
          </Text>
          <Text variant="bodyStrong">
            {en.assessment.planBody(data.plan.targetLevel, data.plan.weeks, data.plan.dailyMinutes)}
          </Text>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  hero: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
});
