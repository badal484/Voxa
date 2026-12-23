import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { NATIVE_LANGUAGES } from '@voxa/shared';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Button } from '../../components/Button';
import { OptionCard } from '../../components/OptionCard';
import { Screen } from '../../components/Screen';
import { StepHeader } from '../../components/StepHeader';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { en } from '../../i18n/en';
import type { OnboardingStackParams } from '../../navigation/types';
import { useOnboarding } from '../../stores/onboarding';

type Props = NativeStackScreenProps<OnboardingStackParams, 'NativeLanguage'>;

export function NativeLanguageScreen({ navigation }: Props) {
  const selected = useOnboarding((s) => s.nativeLanguage);
  const set = useOnboarding((s) => s.set);
  const [query, setQuery] = useState('');

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return NATIVE_LANGUAGES;
    return NATIVE_LANGUAGES.filter(
      (l) => l.english.toLowerCase().includes(q) || l.native.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <Screen
      footer={
        <Button
          label={en.common.continue}
          disabled={!selected}
          onPress={() => navigation.navigate('Age')}
        />
      }
    >
      <StepHeader step={1} />
      <Text variant="h1">{en.nativeLanguage.title}</Text>
      <Text tone="muted">{en.nativeLanguage.subtitle}</Text>
      <TextField
        label={en.nativeLanguage.search}
        placeholder="Hindi, Português, العربية…"
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
      />
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {list.map((l) => (
          <OptionCard
            key={l.code}
            testID={`lang-${l.code}`}
            title={l.native}
            subtitle={l.english}
            selected={selected === l.code}
            onPress={() => set({ nativeLanguage: l.code })}
          />
        ))}
      </View>
    </Screen>
  );
}
