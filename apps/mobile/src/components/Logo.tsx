import { StyleSheet, View } from 'react-native';
import { palette } from '../theme';

interface Props {
  size?: number;
  barColor?: string;
  dotColor?: string;
}

/**
 * The Voxa mark: four waveform bars forming a V, with the coral dot (the learner's voice).
 * Geometry matches the 64×64 SVG on the brand board; built from Views so it can animate cheaply.
 */
export const LOGO_BARS = [
  { x: 5.5, h: 40 },
  { x: 17, h: 28 },
  { x: 40, h: 28 },
  { x: 51.5, h: 40 },
] as const;

export function Logo({ size = 64, barColor = palette.iris, dotColor = palette.coral }: Props) {
  const u = size / 64;
  return (
    <View style={{ width: size, height: size }} accessibilityRole="image" accessibilityLabel="Voxa">
      {LOGO_BARS.map((b) => (
        <View
          key={b.x}
          style={[
            styles.abs,
            {
              left: b.x * u,
              top: (52 - b.h) * u,
              width: 7 * u,
              height: b.h * u,
              borderRadius: 3.5 * u,
              backgroundColor: barColor,
            },
          ]}
        />
      ))}
      <View
        style={[
          styles.abs,
          {
            left: 28 * u,
            top: 44.5 * u,
            width: 8 * u,
            height: 8 * u,
            borderRadius: 4 * u,
            backgroundColor: dotColor,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({ abs: { position: 'absolute' } });
