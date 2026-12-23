import { useNavigation } from '@react-navigation/native';
import { findLanguage } from '@voxa/shared';
import { Alert, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en, GOAL_LABELS } from '../../i18n/en';
import { api } from '../../services/api';
import { friendlyMessage } from '../../services/api/errors';
import { useSession } from '../../stores/session';
import { radii, spacing, useTheme } from '../../theme';

function Row({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: colors.line }]}>
      <Text style={{ flex: 1 }}>{label}</Text>
      <Text tone="muted">{value}</Text>
    </View>
  );
}

export function ProfileScreen() {
  const { colors } = useTheme();
  const me = useSession((s) => s.me);
  const signOut = useSession((s) => s.signOut);
  const p = me?.profile;
  const navigation = useNavigation();

  function confirmDelete() {
    Alert.alert(en.profile.deleteConfirmTitle, en.profile.deleteConfirmBody, [
      { text: 'Keep my account', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteAccount();
            await signOut();
          } catch (err) {
            Alert.alert('Could not delete', friendlyMessage(err));
          }
        },
      },
    ]);
  }

  return (
    <Screen edges={['top']}>
      <Text variant="h1">{en.profile.title}</Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        <Row label="Email" value={me?.email ?? '—'} />
        <Row
          label="First language"
          value={(p?.nativeLanguage && findLanguage(p.nativeLanguage)?.native) || '—'}
        />
        <Row label="Goal" value={(p?.goal && GOAL_LABELS[p.goal]?.title) || '—'} />
        <Row label="Daily goal" value={p?.dailyMinutes ? `${p.dailyMinutes} min` : '—'} />
        <Row label="Coach" value={p?.coach ? p.coach[0]!.toUpperCase() + p.coach.slice(1) : '—'} />
      </View>
      <Button
        kind="secondary"
        label={en.memories.open}
        onPress={() => navigation.navigate('Memories')}
      />
      <Button kind="secondary" label={en.profile.signOut} onPress={signOut} />
      <Button kind="ghost" label={en.profile.deleteAccount} onPress={confirmDelete} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, borderWidth: 1, paddingHorizontal: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
