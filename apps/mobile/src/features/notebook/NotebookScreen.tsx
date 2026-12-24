import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { REVIEW_RATINGS, type NotebookCard, type ReviewBody } from '@voxa/shared';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { friendlyMessage } from '../../services/api/errors';
import { radii, spacing, useTheme } from '../../theme';
import { formatInterval } from './interval';

/** The learner's own mistakes, reviewed with spaced repetition (FSRS on the server). */
export function NotebookScreen() {
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['notebook'],
    queryFn: api.notebook,
  });
  // A review session works through a snapshot of the cards that were due when it started.
  const [session, setSession] = useState<NotebookCard[] | null>(null);

  if (session) {
    return (
      <ReviewSession
        cards={session}
        onClose={() => {
          setSession(null);
          void refetch();
        }}
      />
    );
  }

  return (
    <Screen edges={['top']}>
      <Text variant="h1">{en.notebook.title}</Text>
      <Text tone="muted">{en.notebook.subtitle}</Text>

      {isLoading ? <ActivityIndicator /> : null}
      {error ? (
        <Card>
          <Text>{friendlyMessage(error)}</Text>
          <Button kind="secondary" label={en.common.retry} onPress={() => void refetch()} />
        </Card>
      ) : null}

      {data ? (
        <>
          <View style={styles.stats}>
            <Stat value={data.dueCount} label={en.notebook.due} />
            <Stat value={data.beaten} label={en.notebook.beaten} />
            <Stat value={data.total} label={en.notebook.total} />
          </View>

          {data.total === 0 ? (
            <Text tone="muted">{en.notebook.empty}</Text>
          ) : data.dueCount > 0 ? (
            <Button
              label={`${en.notebook.start} (${data.dueCount})`}
              onPress={() => setSession(data.due)}
              testID="notebook-start"
            />
          ) : (
            <Card>
              <Text variant="bodyStrong">{en.notebook.caughtUp}</Text>
              <Text tone="muted">
                {data.nextDueAt
                  ? `${en.notebook.nextDue}: ${formatInterval(data.nextDueAt)}`
                  : en.notebook.caughtUpBody}
              </Text>
            </Card>
          )}

          {data.recent.length > 0 ? <Text variant="h2">{en.notebook.recent}</Text> : null}
          {data.recent.map((c) => (
            <Card key={c.id}>
              <View style={styles.cardHead}>
                <Text variant="caption" tone="subtle">
                  {c.category}
                </Text>
                {c.beaten ? (
                  <Text variant="caption" tone="success">
                    {en.notebook.beatenBadge}
                  </Text>
                ) : null}
              </View>
              <Text tone="muted" style={styles.strike}>
                {c.original}
              </Text>
              <Text variant="bodyStrong">{c.corrected}</Text>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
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

function ReviewSession({ cards, onClose }: { cards: NotebookCard[]; onClose: () => void }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const queryClient = useQueryClient();
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const card = cards[index];

  const review = useMutation({
    mutationFn: ({ id, rating }: { id: string; rating: ReviewBody['rating'] }) =>
      api.reviewCard(id, rating),
    onSuccess: () => {
      setFailed(null);
      setRevealed(false);
      setIndex((i) => i + 1);
      void queryClient.invalidateQueries({ queryKey: ['today'] });
    },
    onError: (err) => setFailed(friendlyMessage(err)),
  });

  if (!card) {
    return (
      <Screen
        scroll={false}
        style={styles.center}
        footer={<Button label={en.notebook.close} onPress={onClose} />}
      >
        <Text variant="h1" center>
          {en.notebook.done}
        </Text>
        <Text tone="muted" center>
          {en.notebook.doneBody}
        </Text>
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        revealed ? (
          <View style={styles.ratings} accessibilityLabel={en.notebook.howWell}>
            {REVIEW_RATINGS.map((r) => (
              <Pressable
                key={r}
                testID={`rate-${r}`}
                accessibilityRole="button"
                accessibilityLabel={`${en.notebook.ratings[r]}, ${formatInterval(card.intervals[r] ?? card.dueAt)}`}
                disabled={review.isPending}
                onPress={() => review.mutate({ id: card.id, rating: r })}
                style={({ pressed }) => [
                  styles.rating,
                  {
                    backgroundColor: r === 'again' ? colors.warningBg : colors.surface,
                    borderColor: colors.line,
                    opacity: pressed || review.isPending ? 0.7 : 1,
                  },
                ]}
              >
                <Text variant="bodyStrong" center>
                  {en.notebook.ratings[r]}
                </Text>
                <Text variant="caption" tone="muted" center>
                  {formatInterval(card.intervals[r] ?? card.dueAt)}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Button label={en.notebook.reveal} onPress={() => setRevealed(true)} testID="reveal" />
        )
      }
    >
      <View style={styles.head}>
        <Text variant="caption" tone="subtle">
          {en.notebook.progress} {index + 1} / {cards.length}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={en.notebook.close}
          onPress={onClose}
          hitSlop={12}
        >
          <Text tone="primary">{en.notebook.close}</Text>
        </Pressable>
      </View>

      <View style={[styles.line, { backgroundColor: colors.warningBg }]}>
        <Text variant="caption" tone="warning">
          {en.notebook.youSaid}
        </Text>
        <Text variant="h2">{card.original}</Text>
      </View>

      {revealed ? (
        <Animated.View
          entering={reduced ? undefined : FadeIn}
          exiting={reduced ? undefined : FadeOut}
          style={styles.answer}
        >
          <View style={[styles.line, { backgroundColor: colors.successBg }]}>
            <Text variant="caption" tone="success">
              {en.notebook.better}
            </Text>
            <Text variant="h2">{card.corrected}</Text>
          </View>
          <Text tone="muted">{card.explanationNative ?? card.explanation}</Text>
          <Text variant="small" tone="subtle">
            {en.notebook.howWell}
          </Text>
        </Animated.View>
      ) : (
        <Text tone="muted">{en.notebook.tapToReveal}</Text>
      )}
      {failed ? <Text tone="warning">{failed}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  stat: {
    flexGrow: 1,
    flexBasis: 90,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.sm,
    alignItems: 'center',
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between' },
  strike: { textDecorationLine: 'line-through' },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  line: { borderRadius: radii.lg, padding: spacing.md, gap: spacing.xxs },
  answer: { gap: spacing.sm },
  ratings: { flexDirection: 'row', gap: spacing.xs },
  rating: {
    flex: 1,
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingVertical: spacing.sm,
    minHeight: 60,
    justifyContent: 'center',
  },
});
