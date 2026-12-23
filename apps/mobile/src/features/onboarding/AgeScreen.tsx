import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AGE_BANDS } from '@voxa/shared';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { OptionCard } from '../../components/OptionCard';
import { Screen } from '../../components/Screen';
import { StepHeader } from '../../components/StepHeader';
import { Text } from '../../components/Text';
import { AGE_LABELS, en } from '../../i18n/en';
import type { OnboardingStackParams } from '../../navigation/types';
import { useOnboarding } from '../../stores/onboarding';
import { radii, spacing, useTheme } from '../../theme';

type Props = NativeStackScreenProps<OnboardingStackParams, 'Age'>;

export function AgeScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const ageBand = useOnboarding((s) => s.ageBand);
  const set = useOnboarding((s) => s.set);
  const blocked = ageBand === 'under_13';
  const note = ageBand === 'under_13' ? en.age.under13 : ageBand === '13_17' ? en.age.teen : null;

  return (
    <Screen
      footer={
        <Button
          label={en.common.continue}
          disabled={!ageBand || blocked}
          onPress={() => navigation.navigate('Goal')}
        />
      }
    >
      <StepHeader step={2} />
      <Text variant="h1">{en.age.title}</Text>
      <Text tone="muted">{en.age.subtitle}</Text>
      <View accessibilityRole="radiogroup" style={styles.grid}>
        {AGE_BANDS.map((band) => (
          <View key={band} style={styles.cell}>
            <OptionCard
              title={AGE_LABELS[band] ?? band}
              selected={ageBand === band}
              onPress={() => set({ ageBand: band })}
            />
          </View>
        ))}
      </View>
      {note ? (
        <View
          style={[
            styles.note,
            { backgroundColor: blocked ? colors.warningBg : colors.primarySoft },
          ]}
        >
          <Text
            variant="small"
            tone={blocked ? 'warning' : 'default'}
            accessibilityLiveRegion="polite"
          >
            {note}
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { width: '48%', flexGrow: 1 },
  note: { borderRadius: radii.lg, padding: spacing.md },
});
