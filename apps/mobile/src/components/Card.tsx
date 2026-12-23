import { StyleSheet, View, type ViewStyle } from 'react-native';
import { radii, spacing, useTheme } from '../theme';

/** A surface card with the standard border and padding. */
export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }, style]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, borderWidth: 1, padding: spacing.md, gap: spacing.xs },
});
