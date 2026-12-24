import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Share, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import { Button } from '../../components/Button';
import { Logo } from '../../components/Logo';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { useSession } from '../../stores/session';
import { radii, spacing, useLayout, useTheme } from '../../theme';

/** A streak milestone (7, 30, 100, 365 days), with a card the learner can share if they like. */
export function CelebrateScreen() {
  const { params } = useRoute<RouteProp<RootStackParams, 'Celebrate'>>();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const { scale } = useLayout();
  const me = useSession((s) => s.me);
  const progress = useQuery({ queryKey: ['progress'], queryFn: api.progress }).data;
  const minutes = progress?.totals.minutes ?? 0;
  const lines = [
    en.celebrate.streakLine(params.streak),
    progress && progress.mistakesBeaten > 0 ? en.celebrate.beaten(progress.mistakesBeaten) : null,
    progress?.cefrLevel ? en.celebrate.level(progress.cefrLevel) : null,
  ].filter((l): l is string => !!l);

  // Children don't get a share button: the card would carry their name and progress.
  const canShare = !me?.childMode;
  const share = () =>
    Share.share({ message: en.celebrate.shareText(params.streak, minutes) }).catch(() => undefined);

  return (
    <Screen>
      <View style={styles.body}>
        <Animated.View entering={reduced ? undefined : ZoomIn.springify()}>
          <Text variant="display" center style={{ fontSize: scale(96), lineHeight: scale(104) }}>
            {params.streak}
          </Text>
        </Animated.View>
        <Text variant="h1" center>
          {en.celebrate.title}
        </Text>
        {minutes > 0 ? (
          <Text tone="muted" center>
            {en.celebrate.spoken(minutes)}
          </Text>
        ) : null}
        <Animated.View
          entering={reduced ? undefined : FadeInUp.delay(200)}
          style={[styles.card, { backgroundColor: colors.primary }]}
          accessibilityLabel={lines.join('. ')}
        >
          <Logo size={28} barColor={colors.onPrimary} />
          {lines.map((l) => (
            <Text key={l} variant="bodyStrong" tone="onPrimary">
              {l}
            </Text>
          ))}
        </Animated.View>
      </View>
      <View style={{ gap: spacing.xs }}>
        {canShare ? <Button label={en.celebrate.share} onPress={share} /> : null}
        <Button
          kind={canShare ? 'ghost' : 'primary'}
          label={en.celebrate.close}
          onPress={() => navigation.goBack()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  card: { alignSelf: 'stretch', borderRadius: radii.xl, padding: spacing.lg, gap: spacing.xs },
});
