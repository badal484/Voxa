import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { fonts, motion, radii, useTheme } from '../theme';
import { Text } from './Text';

type Kind = 'primary' | 'secondary' | 'coral' | 'ghost';

interface Props {
  label: string;
  onPress: () => void;
  kind?: Kind;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: ViewStyle;
  testID?: string;
  /** What a screen reader says, when the visible label is too terse (defaults to the label). */
  accessibilityLabel?: string;
}

/** Large, friendly button. Scales down on press (UI thread), shows a spinner while busy. */
export function Button({
  label,
  onPress,
  kind = 'primary',
  loading,
  disabled,
  icon,
  style,
  testID,
  accessibilityLabel,
}: Props) {
  const { colors } = useTheme();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const inactive = disabled || loading;

  const palette = {
    primary: { bg: colors.primary, fg: colors.onPrimary, border: 'transparent' },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.line },
    coral: { bg: colors.learner, fg: colors.onLearner, border: 'transparent' },
    ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  }[kind];

  return (
    <Animated.View style={[animated, style]}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: !!inactive, busy: !!loading }}
        disabled={inactive}
        onPress={onPress}
        onPressIn={() => {
          scale.set(withSpring(motion.pressScale, motion.spring));
        }}
        onPressOut={() => {
          scale.set(withSpring(1, motion.spring));
        }}
        style={[
          styles.base,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border,
            opacity: disabled ? 0.45 : 1,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator color={palette.fg} />
        ) : (
          <View style={styles.row}>
            {icon}
            <Text style={{ color: palette.fg, fontFamily: fonts.bodySemiBold, fontSize: 16 }}>
              {label}
            </Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 54,
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
