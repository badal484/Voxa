import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { palette, useLayout } from '../theme';
import { CoachOrb } from './CoachOrb';

export type OrbMode = 'idle' | 'listening' | 'thinking' | 'speaking';

interface Props {
  mode: OrbMode;
  size?: number;
}

/**
 * The coach during a call. Speaking: the orb pulses like a voice. Listening: a soft ring
 * ripples outward, inviting the learner to talk. Thinking: the ring breathes slowly.
 * With Reduce Motion, states are shown by the ring alone, without movement.
 */
export function VoiceOrb({ mode, size: design = 180 }: Props) {
  const size = useLayout().scale(design);
  const reduce = useReducedMotion();
  const pulse = useSharedValue(1);
  const ring = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(pulse);
    cancelAnimation(ring);
    if (reduce) {
      pulse.set(1);
      ring.set(mode === 'idle' ? 0 : 0.5);
      return;
    }
    if (mode === 'speaking') {
      pulse.set(
        withRepeat(
          withSequence(withTiming(1.07, { duration: 220 }), withTiming(0.98, { duration: 260 })),
          -1,
          true,
        ),
      );
      ring.set(withTiming(0.35, { duration: 200 }));
    } else if (mode === 'listening') {
      pulse.set(withTiming(1, { duration: 200 }));
      ring.set(0);
      ring.set(
        withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false),
      );
    } else if (mode === 'thinking') {
      pulse.set(
        withRepeat(withTiming(1.03, { duration: 900, easing: Easing.inOut(Easing.sin) }), -1, true),
      );
      ring.set(withRepeat(withTiming(0.6, { duration: 900 }), -1, true));
    } else {
      pulse.set(withTiming(1, { duration: 300 }));
      ring.set(withTiming(0, { duration: 300 }));
    }
  }, [mode, reduce, pulse, ring]);

  const orbStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.get() }] }));
  const ringStyle = useAnimatedStyle(() => {
    const r = ring.get();
    return {
      opacity: mode === 'listening' && !reduce ? 0.55 * (1 - r) : 0.25 + 0.3 * r,
      transform: [{ scale: mode === 'listening' && !reduce ? 1 + 0.45 * r : 1.12 }],
    };
  });

  const ringColor = mode === 'listening' ? palette.coral : palette.iris;
  const box = size * 1.6;
  return (
    <View style={[styles.box, { width: box, height: box }]} accessibilityLabel={`Coach: ${mode}`}>
      <Animated.View
        style={[
          styles.ring,
          { width: size, height: size, borderRadius: size / 2, borderColor: ringColor },
          ringStyle,
        ]}
      />
      <Animated.View style={orbStyle}>
        <CoachOrb size={size} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 3 },
});
