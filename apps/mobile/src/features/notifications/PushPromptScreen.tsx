import { useNavigation } from '@react-navigation/native';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { Button } from '../../components/Button';
import { CoachOrb } from '../../components/CoachOrb';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import { askPushPermission, markPushPromptSeen, registerForPush } from '../../services/push';
import { spacing } from '../../theme';

/**
 * Our own explanation before the system prompt, shown once after the first conversation (when
 * the value is clear). Saying "Maybe later" keeps the one-time system prompt for later.
 */
export function PushPromptScreen() {
  const navigation = useNavigation();
  const reduced = useReducedMotion();
  const allow = async () => {
    if (await askPushPermission()) await registerForPush();
    navigation.goBack();
  };
  return (
    <Screen>
      <Animated.View entering={reduced ? undefined : FadeIn} style={styles.body}>
        <CoachOrb size={96} />
        <Text variant="h1" center>
          {en.pushPrompt.title}
        </Text>
        <Text tone="muted" center>
          {en.pushPrompt.body}
        </Text>
      </Animated.View>
      <View style={{ gap: spacing.xs }}>
        <Button label={en.pushPrompt.allow} onPress={allow} />
        <Button
          kind="ghost"
          label={en.pushPrompt.later}
          onPress={() => {
            markPushPromptSeen();
            navigation.goBack();
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xxxl,
  },
});
