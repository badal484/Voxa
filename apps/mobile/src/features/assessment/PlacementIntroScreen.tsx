import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { OptionCard } from '../../components/OptionCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { VoiceOrb } from '../../components/VoiceOrb';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { radii, spacing, useTheme } from '../../theme';

type Props = NativeStackScreenProps<RootStackParams, 'PlacementIntro'>;

/**
 * Before the spoken test: what to expect, and (for a placement) a self-rating that gives the
 * adaptive test a sensible first question.
 */
export function PlacementIntroScreen({ route, navigation }: Props) {
  const { kind } = route.params;
  const { colors } = useTheme();
  const [rating, setRating] = useState<number | null>(null);
  const placement = kind === 'placement';

  const start = () =>
    navigation.replace('Conversation', {
      scenarioId: kind,
      assessment: { kind, ...(rating ? { selfRating: rating } : {}) },
    });

  return (
    <Screen
      footer={
        <>
          <Button
            label={en.placement.start}
            onPress={start}
            disabled={placement && rating === null}
            testID="placement-start"
          />
          <Button kind="ghost" label={en.placement.later} onPress={() => navigation.goBack()} />
        </>
      }
    >
      <View style={styles.hero}>
        <VoiceOrb mode="idle" size={110} />
        <Text variant="h1" center>
          {placement ? en.placement.title : en.placement.checkinTitle}
        </Text>
        <Text tone="muted" center>
          {placement ? en.placement.body : en.placement.checkinBody}
        </Text>
      </View>

      <View style={[styles.tips, { backgroundColor: colors.primarySoft }]}>
        {en.placement.tips.map((t) => (
          <Text key={t} variant="small">
            • {t}
          </Text>
        ))}
      </View>

      {placement ? (
        <View style={styles.options} accessibilityRole="radiogroup">
          <Text variant="h2">{en.placement.selfRatingTitle}</Text>
          {en.placement.selfRatings.map((r, i) => (
            <OptionCard
              key={r.title}
              testID={`self-rating-${i + 1}`}
              title={r.title}
              subtitle={r.sub}
              selected={rating === i + 1}
              onPress={() => setRating(i + 1)}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: spacing.sm },
  tips: { borderRadius: radii.xl, padding: spacing.md, gap: spacing.xxs },
  options: { gap: spacing.xs },
});
