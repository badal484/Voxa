import { findLanguage } from '@voxa/shared';
import { StyleSheet, View } from 'react-native';
import { CoachOrb } from '../../components/CoachOrb';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en, GOAL_LABELS } from '../../i18n/en';
import { useSession } from '../../stores/session';
import { radii, spacing, useTheme } from '../../theme';

export function HomeScreen() {
  const { colors } = useTheme();
  const me = useSession((s) => s.me);
  const p = me?.profile;
  const name = p?.displayName ?? 'there';
  const goal = p?.goal ? GOAL_LABELS[p.goal]?.title : null;
  const language = p?.nativeLanguage ? findLanguage(p.nativeLanguage)?.native : null;

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <CoachOrb size={44} />
        <View style={{ flex: 1 }}>
          <Text variant="small" tone="subtle">
            {en.home.greeting}
          </Text>
          <Text variant="h2">{name}</Text>
        </View>
      </View>

      <View style={[styles.hero, { backgroundColor: colors.primary }]}>
        <Text variant="caption" style={{ color: '#E4E2FF' }}>
          {en.home.today} · {p?.dailyMinutes ?? 15} min
        </Text>
        <Text variant="h1" tone="onPrimary">
          {goal ? `Your plan: ${goal}` : 'Your plan is ready'}
        </Text>
        <Text variant="small" style={{ color: '#E4E2FF' }}>
          {en.home.comingSoon}
        </Text>
      </View>

      <View style={styles.row}>
        <View style={[styles.stat, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text variant="caption" tone="subtle">
            Level
          </Text>
          <Text variant="h1">{p?.cefrLevel ?? '—'}</Text>
          <Text variant="caption" tone="muted">
            Take the level test soon
          </Text>
        </View>
        <View style={[styles.stat, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text variant="caption" tone="subtle">
            Fixes in
          </Text>
          <Text variant="h2">{language ?? '—'}</Text>
          <Text variant="caption" tone="muted">
            Your first language
          </Text>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hero: { borderRadius: radii.xxl, padding: spacing.lg, gap: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, borderRadius: radii.xl, borderWidth: 1, padding: spacing.md, gap: 4 },
});
