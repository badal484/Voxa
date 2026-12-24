import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { PLAN_LIMITS, STREAK_FREEZES_PER_MONTH } from '@voxa/shared';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { useSession } from '../../stores/session';
import { radii, spacing, useTheme } from '../../theme';
import { shortDate } from './storeLinks';

/** After a purchase or a restore: what the plan now includes, and when it renews. */
export function PurchaseSuccessScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const name = useSession((s) => s.me?.profile.displayName);
  const e = useQuery({ queryKey: ['billing'], queryFn: api.billing }).data;
  const plan = e?.plan && e.plan !== 'free' ? e.plan : 'pro';
  const benefits = [
    en.purchase.minutes(PLAN_LIMITS[plan].dailyTalkMinutes),
    en.purchase.freezes(STREAK_FREEZES_PER_MONTH[plan]),
    en.purchase.keep,
  ];
  const date = shortDate(e?.expiresAt ?? null);
  return (
    <Screen>
      <View style={styles.body}>
        <Animated.View
          entering={reduced ? undefined : ZoomIn.springify()}
          style={[styles.badge, { backgroundColor: colors.primary }]}
        >
          <Text variant="h2" tone="onPrimary">
            {en.plan[plan].toUpperCase()}
          </Text>
        </Animated.View>
        <Text variant="h1" center>
          {en.purchase.title(en.plan[plan], name)}
        </Text>
        <Animated.View
          entering={reduced ? undefined : FadeInUp.delay(150)}
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}
        >
          {benefits.map((b) => (
            <Text key={b}>✓ {b}</Text>
          ))}
        </Animated.View>
        {date ? (
          <Text variant="small" tone="muted" center>
            {e?.willRenew ? en.purchase.renews(date) : en.purchase.until(date)}
          </Text>
        ) : null}
      </View>
      <Button label={en.purchase.start} onPress={() => navigation.goBack()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  badge: { borderRadius: radii.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  card: {
    alignSelf: 'stretch',
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.sm,
  },
});
