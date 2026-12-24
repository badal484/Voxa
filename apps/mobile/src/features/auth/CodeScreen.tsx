import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { Button } from '../../components/Button';
import { CodeInput } from '../../components/CodeInput';
import { Screen } from '../../components/Screen';
import { StepHeader } from '../../components/StepHeader';
import { Text } from '../../components/Text';
import { config } from '../../config';
import { en } from '../../i18n/en';
import type { OnboardingStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { ApiClientError, friendlyMessage } from '../../services/api/errors';
import { useSession } from '../../stores/session';
import { useTheme } from '../../theme';

type Props = NativeStackScreenProps<OnboardingStackParams, 'Code'>;

export function CodeScreen({ route, navigation }: Props) {
  const { email } = route.params;
  const { colors } = useTheme();
  const signIn = useSession((s) => s.signIn);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(route.params.resendAfterSeconds);
  const submitted = useRef<string | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function verify(value: string) {
    setBusy(true);
    setError(null);
    try {
      const auth = await api.verifyCode(email, value);
      await signIn(auth); // root navigator switches to the app
    } catch (err) {
      setError(friendlyMessage(err));
      if (
        err instanceof ApiClientError &&
        (err.code === 'OTP_EXPIRED' || err.code === 'OTP_TOO_MANY_ATTEMPTS')
      )
        setCode('');
    } finally {
      setBusy(false);
    }
  }

  // Submit automatically once all 6 digits are in (also after paste/autofill).
  useEffect(() => {
    if (code.length !== 6 || submitted.current === code) return;
    submitted.current = code;
    void verify(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  async function resend() {
    setError(null);
    try {
      const res = await api.requestCode(email);
      setCode('');
      submitted.current = null;
      setWait(res.resendAfterSeconds);
    } catch (err) {
      setError(friendlyMessage(err));
    }
  }

  return (
    <Screen>
      <StepHeader />
      <Text variant="h1">{en.code.title}</Text>
      <Text tone="muted">
        {en.code.sentTo} <Text variant="bodyStrong">{email}</Text>
      </Text>
      <CodeInput value={code} onChange={setCode} error={!!error} />
      {busy ? <ActivityIndicator color={colors.primary} /> : null}
      {error ? (
        <Text tone="warning" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <View style={{ gap: 4 }}>
        <Button
          kind="ghost"
          label={
            wait > 0 ? `${en.code.resendIn} 0:${String(wait).padStart(2, '0')}` : en.code.resend
          }
          disabled={wait > 0}
          onPress={resend}
        />
        <Button kind="ghost" label={en.code.changeEmail} onPress={() => navigation.goBack()} />
        {/* Signed-out learners can't open a request in the app, so they email us. */}
        <Button
          kind="ghost"
          label={en.support.needHelp}
          onPress={() =>
            void Linking.openURL(
              `mailto:${config.supportEmail}?subject=${encodeURIComponent('Sign-in help')}`,
            ).catch(() => undefined)
          }
          testID="code-help"
        />
      </View>
    </Screen>
  );
}
