import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { Entitlement } from '@voxa/shared';
import { COACH_PROFILES, findLanguage } from '@voxa/shared';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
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

/** "Pro · Renews 12 Mar", "Free", "Pro · Free access until 3 Apr". */
export function planLabel(e: Entitlement | undefined): string {
  if (!e) return '—';
  const name = en.plan[e.plan];
  const date = e.expiresAt
    ? new Date(e.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    : null;
  switch (e.status) {
    case 'trial':
      return `${name} · ${en.plan.trial}${date ? ` · ${en.plan.renews} ${date}` : ''}`;
    case 'active':
      return date ? `${name} · ${en.plan.renews} ${date}` : name;
    case 'cancelled_active':
      return `${name} · ${en.plan.cancelled} ${date ?? ''}`.trim();
    case 'billing_issue':
      return `${name} · ${en.plan.billingIssue}`;
    case 'granted':
      return `${name} · ${en.plan.granted} ${date ?? ''}`.trim();
    default:
      return name;
  }
}

export function ProfileScreen() {
  const { colors } = useTheme();
  const me = useSession((s) => s.me);
  const signOut = useSession((s) => s.signOut);
  const p = me?.profile;
  const navigation = useNavigation();
  const billing = useQuery({ queryKey: ['billing'], queryFn: api.billing }).data;

  const exportData = useMutation({
    mutationFn: api.exportData,
    onSuccess: ({ sentTo }) => Alert.alert(en.profile.exportTitle, en.profile.exportSent(sentTo)),
    onError: (err) => Alert.alert(en.profile.exportFailed, friendlyMessage(err)),
  });

  function confirmDelete() {
    Alert.alert(en.profile.deleteConfirmTitle, en.profile.deleteConfirmBody, [
      { text: en.profile.deleteKeep, style: 'cancel' },
      {
        text: en.profile.deleteConfirm,
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteAccount();
            await signOut();
          } catch (err) {
            Alert.alert(en.profile.deleteFailed, friendlyMessage(err));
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${en.coachPick.title}: ${p ? (COACH_PROFILES[p.coach]?.name ?? '') : ''}`}
          onPress={() => navigation.navigate('ChooseCoach')}
          testID="profile-coach"
        >
          <Row label="Coach" value={p ? `${COACH_PROFILES[p.coach]?.name ?? 'Maya'} ›` : '—'} />
        </Pressable>
        <Row label={en.profile.plan} value={planLabel(billing)} />
      </View>
      {billing?.plan !== 'premium' ? (
        <Button
          label={en.plan.upgrade}
          onPress={() => navigation.navigate('Paywall', { reason: 'upgrade' })}
        />
      ) : null}
      {billing && billing.plan !== 'free' ? (
        <Button
          kind="secondary"
          label={en.sub.open}
          onPress={() => navigation.navigate('Subscription')}
          testID="profile-subscription"
        />
      ) : null}
      <Button
        kind="secondary"
        label={en.profile.redeem}
        onPress={() => navigation.navigate('RedeemCode')}
      />
      <Button
        kind="secondary"
        label={en.notifications.open}
        onPress={() => navigation.navigate('NotificationSettings')}
      />
      <Button kind="secondary" label={en.inbox.open} onPress={() => navigation.navigate('Inbox')} />
      <Button
        kind="secondary"
        label={en.memories.open}
        onPress={() => navigation.navigate('Memories')}
      />
      <Button
        kind="secondary"
        label={en.support.open}
        onPress={() => navigation.navigate('Help')}
        testID="profile-help"
      />
      <Button kind="secondary" label={en.profile.signOut} onPress={signOut} />
      <Button
        kind="ghost"
        label={en.profile.exportData}
        loading={exportData.isPending}
        onPress={() => exportData.mutate()}
        testID="profile-export"
      />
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
