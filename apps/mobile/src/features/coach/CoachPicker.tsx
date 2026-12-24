import { COACH_PROFILES, COACHES, type Coach } from '@voxa/shared';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { CoachOrb } from '../../components/CoachOrb';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import { radii, spacing, useTheme } from '../../theme';

/** The three coaches as cards. Every coach understands every accent; voice and manner differ. */
export function CoachPicker({ value, onChange }: { value: Coach; onChange: (c: Coach) => void }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  return (
    <View accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
      {COACHES.map((c, i) => {
        const p = COACH_PROFILES[c];
        const selected = value === c;
        return (
          <Animated.View key={c} entering={reduced ? undefined : FadeIn.delay(i * 80)}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={en.coachPick.a11y(p.name, p.mood, p.accent)}
              onPress={() => onChange(c)}
              testID={`coach-${c}`}
              style={[
                styles.card,
                {
                  backgroundColor: selected ? colors.primarySoft : colors.surface,
                  borderColor: selected ? colors.primary : colors.line,
                },
              ]}
            >
              <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <CoachOrb size={52} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{p.name}</Text>
                <Text variant="small" tone="muted">
                  {p.mood} · {p.accent}
                </Text>
              </View>
            </Pressable>
          </Animated.View>
        );
      })}
      <Text variant="small" tone="muted">
        {en.coachPick.allAccents}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1.5,
    borderRadius: radii.xl,
    padding: spacing.md,
  },
});
