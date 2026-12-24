import { en } from '../i18n/en';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { palette, useLayout } from '../theme';

interface Props {
  size?: number;
  color?: string;
  highlight?: string;
}

/** The coach: a breathing orb with eyes that blink every few seconds. Still when Reduce Motion is on. */
export function CoachOrb({
  size: design = 96,
  color = palette.iris,
  highlight = '#C9C5FF',
}: Props) {
  const size = useLayout().scale(design);
  const reduceMotion = useReducedMotion();
  const breathe = useSharedValue(1);
  const blink = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;
    breathe.value = withRepeat(
      withTiming(1.05, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    blink.value = withRepeat(
      withSequence(
        withDelay(4200, withTiming(0.1, { duration: 90 })),
        withTiming(1, { duration: 120 }),
      ),
      -1,
    );
  }, [reduceMotion, breathe, blink]);

  const orbStyle = useAnimatedStyle(() => ({ transform: [{ scale: breathe.value }] }));
  const eyeStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: blink.value }] }));

  const eyeW = Math.max(3, Math.round(size * 0.11));
  const eyeH = Math.max(4, Math.round(size * 0.17));
  const eyeTop = Math.round(size * 0.38);

  return (
    <Animated.View
      accessibilityRole="image"
      accessibilityLabel={en.coachPick.orb}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          overflow: 'hidden',
        },
        orbStyle,
      ]}
    >
      <View
        style={[
          styles.abs,
          {
            width: size * 0.7,
            height: size * 0.7,
            borderRadius: size,
            left: size * 0.05,
            top: size * 0.02,
            backgroundColor: highlight,
            opacity: 0.45,
          },
        ]}
      />
      {[0.32, 0.57].map((x) => (
        <Animated.View
          key={x}
          style={[
            styles.abs,
            {
              left: size * x,
              top: eyeTop,
              width: eyeW,
              height: eyeH,
              borderRadius: eyeW,
              backgroundColor: '#FFFFFF',
            },
            eyeStyle,
          ]}
        />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ abs: { position: 'absolute' } });
