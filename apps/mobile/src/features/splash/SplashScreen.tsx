import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Text } from '../../components/Text';
import { LOGO_BARS } from '../../components/Logo';
import { motion, palette, useLayout } from '../../theme';

const SIZE = 140;
const U = SIZE / 64;

function Bar({ x, h, progress }: { x: number; h: number; progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({
    // Grow from the base: shift down by half the missing height while scaling.
    transform: [{ translateY: ((1 - progress.value) * h * U) / 2 }, { scaleY: progress.value }],
  }));
  return (
    <Animated.View
      style={[
        styles.abs,
        {
          left: x * U,
          top: (52 - h) * U,
          width: 7 * U,
          height: h * U,
          borderRadius: 3.5 * U,
          backgroundColor: '#FFFFFF',
        },
        style,
      ]}
    />
  );
}

/**
 * Brand splash (design board 0): bars spring up one by one, the coral dot drops in,
 * then the wordmark and tagline fade up. 1.4 s total; instant with Reduce Motion.
 */
export function SplashScreen() {
  const reduce = useReducedMotion();
  const { scale } = useLayout();
  const bars = [useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  const dot = useSharedValue(0);
  const word = useSharedValue(0);

  useEffect(() => {
    if (reduce) {
      bars.forEach((b) => (b.value = 1));
      dot.value = 1;
      word.value = 1;
      return;
    }
    bars.forEach(
      (b, i) => (b.value = withDelay(100 + i * 100, withSpring(1, motion.springBouncy))),
    );
    dot.value = withDelay(650, withSpring(1, motion.springBouncy));
    word.value = withDelay(
      1000,
      withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  const dotStyle = useAnimatedStyle(() => ({
    opacity: dot.value,
    transform: [{ translateY: (1 - dot.value) * -60 }],
  }));
  const wordStyle = useAnimatedStyle(() => ({
    opacity: word.value,
    transform: [{ translateY: (1 - word.value) * 8 }],
  }));

  return (
    <View style={styles.root} accessibilityLabel="Voxa is loading">
      <View style={{ width: SIZE, height: SIZE }}>
        {LOGO_BARS.map((b, i) => (
          <Bar key={b.x} x={b.x} h={b.h} progress={bars[i]!} />
        ))}
        <Animated.View
          style={[
            styles.abs,
            {
              left: 28 * U,
              top: 44.5 * U,
              width: 8 * U,
              height: 8 * U,
              borderRadius: 4 * U,
              backgroundColor: palette.coralSoft,
            },
            dotStyle,
          ]}
        />
      </View>
      <Animated.View style={[styles.words, wordStyle]}>
        <Text style={[styles.wordmark, { fontSize: scale(64), lineHeight: scale(68) }]}>voxa</Text>
        <Text tone="onPrimary" style={styles.tagline}>
          Speak with confidence.
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: palette.iris,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 22,
  },
  abs: { position: 'absolute' },
  words: { alignItems: 'center', gap: 10 },
  wordmark: {
    fontFamily: 'SpaceGrotesk-SemiBold',
    fontSize: 64,
    lineHeight: 68,
    letterSpacing: -2.5,
    color: '#FFFFFF',
  },
  tagline: { fontSize: 17, color: '#E4E2FF' },
});
