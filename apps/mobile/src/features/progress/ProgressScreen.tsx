import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { SUB_SCORE_KEYS } from '@voxa/shared';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Bar } from '../../components/Bar';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ScoreRing } from '../../components/ScoreRing';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { friendlyMessage } from '../../services/api/errors';
import { radii, spacing, useLayout, useTheme } from '../../theme';
import { formatInterval } from '../notebook/interval';

export function ProgressScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { scale } = useLayout();
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['progress'],
    queryFn: api.progress,
  });

  return (
    <Screen edges={['top']}>
      <Text variant="h1">{en.progress.title}</Text>
      {isLoading ? <ActivityIndicator /> : null}
      {error ? (
        <Card>
          <Text>{friendlyMessage(error)}</Text>
          <Button kind="secondary" label={en.common.retry} onPress={() => void refetch()} />
        </Card>
      ) : null}

      {data ? (
        <>
          {data.score === null ? (
            <Card style={styles.centerCard}>
              <Text tone="muted" center>
                {en.progress.noScore}
              </Text>
              <Button
                label={en.progress.findLevel}
                onPress={() => navigation.navigate('PlacementIntro', { kind: 'placement' })}
              />
            </Card>
          ) : (
            <Card style={styles.centerCard}>
              <ScoreRing
                score={data.score}
                label={data.cefrLevel ?? en.progress.score}
                size={160}
              />
              {data.range ? (
                <Text variant="small" tone="muted">
                  {en.assessment.range} {data.range[0]} {en.assessment.and} {data.range[1]}
                </Text>
              ) : null}
              {data.scoreHistory.length > 1 ? (
                <View
                  style={[styles.history, { height: scale(120) }]}
                  accessibilityLabel={en.progress.history}
                >
                  {data.scoreHistory.map((h) => (
                    <View key={h.at} style={styles.historyItem}>
                      <View
                        style={[
                          styles.historyBar,
                          {
                            // Room left above the score label.
                            height: Math.max(6, (h.score / 100) * (scale(120) - 24)),
                            backgroundColor: colors.primary,
                          },
                        ]}
                      />
                      <Text variant="caption" tone="subtle">
                        {h.score}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
              {data.checkinDue ? (
                <Button
                  kind="coral"
                  label={en.progress.takeCheckin}
                  onPress={() => navigation.navigate('PlacementIntro', { kind: 'checkin' })}
                />
              ) : data.nextCheckinAt ? (
                <Text variant="small" tone="muted">
                  {en.progress.checkinIn}: {formatInterval(data.nextCheckinAt)}
                </Text>
              ) : null}
            </Card>
          )}

          {data.subScores ? (
            <Card>
              <Text variant="label" tone="primary">
                {en.progress.skills}
              </Text>
              {SUB_SCORE_KEYS.map((k) => (
                <Bar
                  key={k}
                  label={en.assessment.subScores[k]}
                  value={data.subScores?.[k] ?? null}
                />
              ))}
            </Card>
          ) : null}

          <Text variant="h2">{en.progress.stats}</Text>
          <View style={styles.grid}>
            <Tile value={data.streakDays} label={en.progress.streak} />
            <Tile value={data.totals.conversations} label={en.progress.conversations} />
            <Tile value={data.totals.minutes} label={en.progress.minutes} />
            <Tile value={data.totals.words} label={en.progress.words} />
            <Tile value={data.mistakesBeaten} label={en.progress.mistakesBeaten} />
            <Tile value={data.skillsMastered} label={en.progress.skillsMastered} />
          </View>

          {data.confidence.recent !== null ? (
            <Card>
              <Text variant="label" tone="primary">
                {en.progress.confidence}
              </Text>
              <Bar label={en.progress.confidence} value={data.confidence.recent / 5} fraction />
              {data.confidence.earlier !== null &&
              data.confidence.recent > data.confidence.earlier ? (
                <Text variant="small" tone="success">
                  {en.progress.confidenceUp}
                </Text>
              ) : null}
            </Card>
          ) : null}

          {data.working.length > 0 ? (
            <Card>
              <Text variant="label" tone="primary">
                {en.progress.working}
              </Text>
              {data.working.map((w) => (
                <Bar key={w.id} label={w.title} value={w.mastery} fraction />
              ))}
            </Card>
          ) : null}

          {data.journey.length > 0 ? (
            <>
              <Text variant="h2">{en.progress.journey}</Text>
              {data.journey.map((w) => (
                <View key={w.week} style={[styles.week, { borderLeftColor: colors.primary }]}>
                  <Text variant="caption" tone="subtle">
                    {en.progress.week} {w.week}
                  </Text>
                  <Text variant="bodyStrong">{w.theme}</Text>
                  <Text variant="small" tone="muted">
                    {w.skills.join(' · ')}
                  </Text>
                </View>
              ))}
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <Text variant="h2">{value.toLocaleString()}</Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  centerCard: { alignItems: 'center', gap: spacing.sm },
  history: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  historyItem: { alignItems: 'center', gap: 2 },
  historyBar: { width: 14, borderRadius: radii.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  tile: { width: '31.5%', borderRadius: radii.lg, borderWidth: 1, padding: spacing.sm, gap: 2 },
  week: { borderLeftWidth: 3, paddingLeft: spacing.sm, gap: 2 },
});
