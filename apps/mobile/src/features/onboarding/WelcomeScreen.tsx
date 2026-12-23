import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { CoachOrb } from '../../components/CoachOrb';
import { Logo } from '../../components/Logo';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import type { OnboardingStackParams } from '../../navigation/types';
import { spacing } from '../../theme';

type Props = NativeStackScreenProps<OnboardingStackParams, 'Welcome'>;

export function WelcomeScreen({ navigation }: Props) {
  return (
    <Screen
      footer={
        <>
          <Button
            testID="welcome-start"
            label={en.welcome.start}
            onPress={() => navigation.navigate('NativeLanguage')}
          />
          <Button
            kind="ghost"
            label={en.welcome.haveAccount}
            onPress={() => navigation.navigate('Email')}
          />
        </>
      }
    >
      <View style={styles.brand}>
        <Logo size={30} />
        <Text variant="h2" style={styles.wordmark}>
          voxa
        </Text>
      </View>
      <View style={styles.hero}>
        <CoachOrb size={168} />
      </View>
      <Text variant="display" center>
        {en.welcome.title}
      </Text>
      <Text tone="muted" center>
        {en.welcome.subtitle}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  wordmark: { letterSpacing: -0.8 },
  hero: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxl,
    flexGrow: 1,
  },
});
