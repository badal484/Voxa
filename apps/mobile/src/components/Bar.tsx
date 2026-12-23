import { StyleSheet, View } from 'react-native';
import { radii, spacing, useTheme } from '../theme';
import { Text } from './Text';

/** A labelled horizontal bar, 0–100 (or 0–1 with `fraction`). */
export function Bar({
  label,
  value,
  fraction,
}: {
  label: string;
  value: number | null;
  fraction?: boolean;
}) {
  const { colors } = useTheme();
  const pct = value === null ? 0 : Math.max(0, Math.min(100, fraction ? value * 100 : value));
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${label} ${value === null ? '—' : Math.round(pct)}`}
    >
      <View style={styles.labels}>
        <Text variant="small">{label}</Text>
        <Text variant="small" tone="muted">
          {value === null ? '—' : fraction ? `${Math.round(pct)}%` : Math.round(pct)}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.line }]}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: colors.primary }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.xxs },
  labels: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { height: 8, borderRadius: radii.pill, overflow: 'hidden' },
  fill: { height: 8, borderRadius: radii.pill },
});
