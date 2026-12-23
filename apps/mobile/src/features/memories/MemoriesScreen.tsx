import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { friendlyMessage } from '../../services/api/errors';
import { spacing } from '../../theme';

type Props = NativeStackScreenProps<RootStackParams, 'Memories'>;

/** "What Maya remembers": the coach's memory, visible and erasable by the learner. */
export function MemoriesScreen({ navigation }: Props) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['memories'], queryFn: api.memories });
  const onError = (err: unknown) => Alert.alert(en.memories.title, friendlyMessage(err));
  const forget = useMutation({
    mutationFn: api.forgetMemory,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['memories'] }),
    onError,
  });
  const forgetAll = useMutation({
    mutationFn: api.forgetAllMemories,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['memories'] }),
    onError,
  });
  const items = data?.items ?? [];

  const confirmAll = () =>
    Alert.alert(en.memories.forgetAllTitle, en.memories.forgetAllBody, [
      { text: en.memories.cancel, style: 'cancel' },
      { text: en.memories.forgetAll, style: 'destructive', onPress: () => forgetAll.mutate() },
    ]);

  return (
    <Screen
      footer={
        <>
          {items.length > 0 ? (
            <Button kind="secondary" label={en.memories.forgetAll} onPress={confirmAll} />
          ) : null}
          <Button kind="ghost" label={en.common.back} onPress={() => navigation.goBack()} />
        </>
      }
    >
      <Text variant="h1">{en.memories.title}</Text>
      <Text tone="muted">{en.memories.subtitle}</Text>
      {isLoading ? <ActivityIndicator /> : null}
      {!isLoading && items.length === 0 ? <Text tone="muted">{en.memories.empty}</Text> : null}
      {items.map((m) => (
        <Card key={m.id} style={styles.row}>
          <Text style={styles.text}>{m.text}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${en.memories.forget}: ${m.text}`}
            onPress={() => forget.mutate(m.id)}
            hitSlop={10}
          >
            <Text variant="small" tone="primary">
              {en.memories.forget}
            </Text>
          </Pressable>
        </Card>
      ))}
      <View style={{ height: spacing.md }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  text: { flex: 1 },
});
