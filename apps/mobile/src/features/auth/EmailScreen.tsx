import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { emailSchema } from '@voxa/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '../../components/Button';
import { CoachOrb } from '../../components/CoachOrb';
import { Screen } from '../../components/Screen';
import { StepHeader } from '../../components/StepHeader';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { en } from '../../i18n/en';
import type { OnboardingStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { friendlyMessage } from '../../services/api/errors';
import { googleAvailable, googleIdToken } from '../../services/auth/google';
import { useSession } from '../../stores/session';
import { spacing } from '../../theme';

type Props = NativeStackScreenProps<OnboardingStackParams, 'Email'>;

export function EmailScreen({ navigation }: Props) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const signIn = useSession((s) => s.signIn);

  async function withGoogle() {
    setGoogleBusy(true);
    setError(undefined);
    try {
      const idToken = await googleIdToken();
      if (!idToken) return; // backed out of Google's picker
      await signIn(await api.googleSignIn(idToken)); // root navigator switches to the app
    } catch (err) {
      setError(friendlyMessage(err));
    } finally {
      setGoogleBusy(false);
    }
  }

  async function send() {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return setError('Check the email address');
    setBusy(true);
    setError(undefined);
    try {
      const res = await api.requestCode(parsed.data);
      navigation.navigate('Code', {
        email: parsed.data,
        resendAfterSeconds: res.resendAfterSeconds,
      });
    } catch (err) {
      setError(friendlyMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <>
          <Button
            testID="email-send"
            label={en.email.send}
            loading={busy}
            disabled={!email}
            onPress={send}
          />
          <Text variant="caption" tone="subtle" center>
            {en.email.privacy}
          </Text>
        </>
      }
    >
      <StepHeader />
      <CoachOrb size={84} />
      <Text variant="h1">{en.email.title}</Text>
      {googleAvailable() ? (
        <View style={{ gap: spacing.xs }}>
          <Button
            kind="secondary"
            label={en.email.google}
            loading={googleBusy}
            disabled={busy}
            onPress={withGoogle}
            testID="google-sign-in"
          />
          <Text variant="caption" tone="subtle" center>
            {en.email.googleSubtitle}
          </Text>
          <Text variant="small" tone="muted" center>
            {en.email.or}
          </Text>
        </View>
      ) : null}
      <Text tone="muted">{en.email.subtitle}</Text>
      <TextField
        testID="email-input"
        label={en.email.label}
        placeholder={en.email.placeholder}
        value={email}
        onChangeText={(t) => {
          setEmail(t);
          setError(undefined);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={send}
        error={error}
      />
    </Screen>
  );
}
