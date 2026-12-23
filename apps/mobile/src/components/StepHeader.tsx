import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { radii, useTheme } from '../theme';

interface Props {
  step?: number;
  total?: number;
  showBack?: boolean;
}

/** Back button plus a segmented progress bar for multi-step flows. */
export function StepHeader({ step, total = 5, showBack = true }: Props) {
  const nav = useNavigation();
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      {showBack && nav.canGoBack() ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          onPress={() => nav.goBack()}
          style={[styles.back, { backgroundColor: colors.surface, borderColor: colors.line }]}
        >
          <Svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke={colors.text}
            strokeWidth={2.2}
          >
            <Path d="M15 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Pressable>
      ) : null}
      {step ? (
        <View
          style={styles.bars}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: total, now: step }}
          accessibilityLabel={`Step ${step} of ${total}`}
        >
          {Array.from({ length: total }, (_, i) => (
            <View
              key={i}
              style={[styles.bar, { backgroundColor: i < step ? colors.primary : colors.line }]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bars: { flex: 1, flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 5, borderRadius: radii.pill },
});
