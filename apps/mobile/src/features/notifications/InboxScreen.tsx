import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InboxItem } from '@voxa/shared';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { radii, spacing, useTheme } from '../../theme';
import { openDeepLink } from './linking';

export function timeAgo(iso: string, now = new Date()): string {
  const m = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (m < 1) return 'now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function InboxScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation<NavigationProp<RootStackParams>>();
  const qc = useQueryClient();
  const inbox = useQuery({ queryKey: ['inbox'], queryFn: api.inbox });
  const refresh = () => qc.invalidateQueries({ queryKey: ['inbox'] });
  const readAll = useMutation({ mutationFn: api.markAllRead, onSuccess: refresh });

  const open = (item: InboxItem) => {
    if (!item.readAt)
      void api
        .markRead(item.id)
        .then(refresh)
        .catch(() => undefined);
    if (item.deepLink) openDeepLink(navigation, item.deepLink);
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Text variant="h1" style={{ flex: 1 }}>
          {en.inbox.title}
        </Text>
        {!!inbox.data?.unread && (
          <Button kind="ghost" label={en.inbox.markAll} onPress={() => readAll.mutate()} />
        )}
      </View>
      {inbox.isLoading && <ActivityIndicator color={colors.primary} />}
      {inbox.data?.items.length === 0 && <Text tone="muted">{en.inbox.empty}</Text>}
      {inbox.data?.items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`${item.readAt ? '' : 'Unread. '}${item.title}. ${item.body}`}
          onPress={() => open(item)}
          style={({ pressed }) => [
            styles.item,
            {
              backgroundColor: item.readAt ? colors.surface : colors.primarySoft,
              borderColor: colors.line,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          {!item.readAt && <View style={[styles.dot, { backgroundColor: colors.primary }]} />}
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <Text variant="bodyStrong">{item.title}</Text>
            <Text variant="small" tone="muted">
              {item.body}
            </Text>
            <Text variant="caption" tone="subtle">
              {timeAgo(item.createdAt)}
            </Text>
          </View>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center' },
  item: {
    flexDirection: 'row',
    gap: spacing.sm,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.md,
  },
  dot: { width: 8, height: 8, borderRadius: radii.pill, marginTop: 8 },
});
