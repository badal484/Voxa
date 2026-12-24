import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { radii, spacing, useTheme } from '../../theme';
import { timeAgo } from '../notifications/InboxScreen';

export function SupportRequestsScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation<NavigationProp<RootStackParams>>();
  const requests = useQuery({ queryKey: ['support'], queryFn: api.supportTickets });

  return (
    <Screen>
      <Text variant="h1">{en.support.requests}</Text>
      {requests.isLoading ? <ActivityIndicator color={colors.primary} /> : null}
      {requests.data?.items.length === 0 ? <Text tone="muted">{en.support.noRequests}</Text> : null}
      {requests.data?.items.map((t) => (
        <Pressable
          key={t.id}
          accessibilityRole="button"
          accessibilityLabel={`${t.unread ? 'New reply. ' : ''}${en.support.request(t.number)}. ${t.subject}. ${en.support.status[t.status]}`}
          onPress={() => navigation.navigate('SupportTicket', { ticketId: t.id })}
          style={({ pressed }) => [
            styles.item,
            {
              backgroundColor: t.unread ? colors.primarySoft : colors.surface,
              borderColor: colors.line,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
          testID={`request-${t.number}`}
        >
          {t.unread ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : null}
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <Text variant="caption" tone="subtle">
              {en.support.request(t.number)} · {timeAgo(t.lastMessageAt)}
            </Text>
            <Text variant="bodyStrong" numberOfLines={2}>
              {t.subject}
            </Text>
            <Text variant="small" tone={t.status === 'waiting' ? 'primary' : 'muted'}>
              {en.support.status[t.status]}
            </Text>
          </View>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
});
