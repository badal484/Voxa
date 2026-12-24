import { useNavigation } from '@react-navigation/native';
import { useMutation } from '@tanstack/react-query';
import { emailSchema } from '@voxa/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { CoachOrb } from '../../components/CoachOrb';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { friendlyMessage } from '../../services/api/errors';
import { useSession } from '../../stores/session';

/**
 * Under 13: a parent says yes before the child talks to the coach. The child types a parent's
 * email; the parent decides on a web page from that email. "I've asked" re-checks.
 */
export function ParentConsentScreen() {
  const navigation = useNavigation();
  const consent = useSession((s) => s.me?.parentalConsent);
  const refreshMe = useSession((s) => s.refreshMe);
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const status = consent?.status ?? 'needed';

  const send = useMutation({
    mutationFn: (parentEmail: string) => api.requestParentalConsent(parentEmail),
    onSuccess: () => refreshMe(),
  });
  const check = useMutation({
    mutationFn: () => refreshMe(),
  });

  const submit = () => {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return setFieldError(en.consent.badEmail);
    setFieldError(undefined);
    send.mutate(parsed.data);
  };

  if (status === 'granted' || status === 'not_needed') {
    return (
      <Screen
        footer={
          <Button
            label={en.consent.start}
            onPress={() => navigation.goBack()}
            testID="consent-done"
          />
        }
      >
        <CoachOrb size={96} />
        <Text variant="h1">{en.consent.grantedTitle}</Text>
        <Text tone="muted">{en.consent.grantedBody}</Text>
      </Screen>
    );
  }

  if (status === 'refused') {
    return (
      <Screen
        footer={
          <Button kind="secondary" label={en.common.back} onPress={() => navigation.goBack()} />
        }
      >
        <Text variant="h1">{en.consent.refusedTitle}</Text>
        <Text tone="muted">{en.consent.refusedBody}</Text>
      </Screen>
    );
  }

  const waiting = status === 'pending';
  return (
    <Screen
      footer={
        <>
          {waiting ? (
            <Button
              label={en.consent.check}
              loading={check.isPending}
              onPress={() => check.mutate()}
              testID="consent-check"
            />
          ) : null}
          <Button
            kind={waiting ? 'secondary' : 'primary'}
            label={waiting ? en.consent.resend : en.consent.send}
            loading={send.isPending}
            disabled={!email}
            onPress={submit}
            testID="consent-send"
          />
        </>
      }
    >
      <CoachOrb size={84} />
      <Text variant="h1">{waiting ? en.consent.waitingTitle : en.consent.title}</Text>
      <Text tone="muted">
        {waiting ? en.consent.waitingBody(consent?.parentEmail ?? '') : en.consent.body}
      </Text>
      <TextField
        testID="consent-email"
        label={en.consent.label}
        placeholder={en.email.placeholder}
        value={email}
        onChangeText={(t) => {
          setEmail(t);
          setFieldError(undefined);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        returnKeyType="send"
        onSubmitEditing={submit}
        error={fieldError ?? (send.error ? friendlyMessage(send.error) : undefined)}
      />
      <Text variant="caption" tone="subtle">
        {en.consent.why}
      </Text>
    </Screen>
  );
}
