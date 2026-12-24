import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { SUPPORT_CATEGORIES, type SupportCategory } from '@voxa/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { OptionCard } from '../../components/OptionCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { ApiClientError, friendlyMessage } from '../../services/api/errors';
import { spacing } from '../../theme';

type Props = NativeStackScreenProps<RootStackParams, 'ContactSupport'>;

export function ContactSupportScreen({ route, navigation }: Props) {
  const { sessionId } = route.params;
  const qc = useQueryClient();
  const [category, setCategory] = useState<SupportCategory | null>(route.params.category ?? null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // Reports need a conversation to point at; elsewhere the option would only confuse.
  const options = SUPPORT_CATEGORIES.filter((c) => c !== 'report_reply' || sessionId);

  const send = async () => {
    if (!category || sending) return;
    if (message.trim().length < 10) return setError(en.support.tooShort);
    setSending(true);
    setError(null);
    try {
      const ticket = await api.createSupportTicket({
        category,
        message: message.trim(),
        ...(sessionId ? { sessionId } : {}),
      });
      await qc.invalidateQueries({ queryKey: ['support'] });
      navigation.replace('SupportTicket', { ticketId: ticket.id });
    } catch (err) {
      setError(
        err instanceof ApiClientError && err.code === 'CONFLICT'
          ? en.support.tooManyOpen
          : friendlyMessage(err),
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen
      footer={
        <Button
          label={en.support.send}
          onPress={send}
          disabled={!category || sending}
          testID="contact-send"
        />
      }
    >
      <Text variant="h1">{en.support.contactTitle}</Text>
      <Text variant="bodyStrong">{en.support.topic}</Text>
      <View accessibilityRole="radiogroup" style={styles.options}>
        {options.map((c) => (
          <OptionCard
            key={c}
            title={en.support.categories[c]}
            selected={category === c}
            onPress={() => setCategory(c)}
            testID={`contact-${c}`}
          />
        ))}
      </View>
      <TextField
        label={en.support.message}
        placeholder={
          category === 'report_reply' ? en.support.reportPlaceholder : en.support.messagePlaceholder
        }
        value={message}
        onChangeText={(t) => {
          setMessage(t);
          if (error) setError(null);
        }}
        multiline
        maxLength={4000}
        style={styles.message}
        {...(error ? { error } : {})}
        testID="contact-message"
      />
      <Text variant="small" tone="muted">
        {en.support.privacy}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  options: { gap: spacing.xs },
  message: { minHeight: 140, textAlignVertical: 'top' },
});
