import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SupportTicket } from '@voxa/shared';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { radii, spacing, useTheme } from '../../theme';
import { timeAgo } from '../notifications/InboxScreen';

type Props = NativeStackScreenProps<RootStackParams, 'SupportTicket'>;

function Message({ m }: { m: SupportTicket['messages'][number] }) {
  const { colors } = useTheme();
  const mine = m.from === 'learner';
  return (
    <View
      style={[
        styles.bubble,
        mine
          ? {
              alignSelf: 'flex-end',
              backgroundColor: colors.primarySoft,
              borderColor: colors.primarySoft,
            }
          : { alignSelf: 'flex-start', backgroundColor: colors.surface, borderColor: colors.line },
      ]}
      accessible
      accessibilityLabel={`${mine ? en.support.you : (m.authorName ?? '')}: ${m.body}`}
    >
      <Text variant="caption" tone="subtle">
        {mine ? en.support.you : m.authorName} · {timeAgo(m.createdAt)}
      </Text>
      <Text selectable>{m.body}</Text>
    </View>
  );
}

export function SupportTicketScreen({ route }: Props) {
  const { ticketId } = route.params;
  const { colors } = useTheme();
  const qc = useQueryClient();
  const key = ['support', ticketId];
  const ticket = useQuery({
    queryKey: key,
    queryFn: async () => {
      const t = await api.supportTicket(ticketId);
      // Opening it marks replies read: refresh the list and its badge.
      void qc.invalidateQueries({ queryKey: ['support'], exact: true });
      return t;
    },
  });
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const update = async (fn: () => Promise<SupportTicket>) => {
    setBusy(true);
    setError(null);
    try {
      qc.setQueryData(key, await fn());
      void qc.invalidateQueries({ queryKey: ['support'], exact: true });
      return true;
    } catch {
      setError(en.support.notSent);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const text = reply.trim();
    if (!text || busy) return;
    if (await update(() => api.replySupportTicket(ticketId, text))) setReply('');
  };

  const t = ticket.data;
  if (!t) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }
  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <TextField
            label={en.support.reply}
            placeholder={en.support.replyPlaceholder}
            value={reply}
            onChangeText={setReply}
            multiline
            maxLength={4000}
            {...(error ? { error } : {})}
            testID="ticket-reply"
          />
          <Button
            label={en.support.send}
            onPress={send}
            disabled={!reply.trim() || busy}
            testID="ticket-send"
          />
        </View>
      }
    >
      <Text variant="caption" tone="subtle">
        {en.support.request(t.number)} · {en.support.status[t.status]}
      </Text>
      <Text variant="h2">{t.subject}</Text>
      {t.messages.map((m) => (
        <Message key={m.id} m={m} />
      ))}
      {t.status === 'resolved' ? (
        <Text tone="muted" center>
          {en.support.resolvedNote}
        </Text>
      ) : (
        <Button
          kind="ghost"
          label={en.support.solved}
          onPress={() => void update(() => api.resolveSupportTicket(ticketId))}
          disabled={busy}
          testID="ticket-solved"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bubble: {
    maxWidth: '88%',
    gap: spacing.xxs,
    padding: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  footer: { gap: spacing.xs },
});
